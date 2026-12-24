import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestPostInterviewAnalysis, requestEligibilityClassification } from "@/lib/openai/analysis";
import { ANALYSIS_PROMPT_VERSION, STRUCTURED_SCHEMA_VERSION, ELIGIBILITY_SCHEMA_VERSION } from "@/lib/analysis/constants";

vi.mock("@/lib/server-runtime-env", () => ({
  getServerRuntimeEnv: () => ({ OPENAI_ANALYSIS_MODEL: "gpt-4o-mini", OPENAI_API_KEY: "test-only" }),
}));

afterEach(() => vi.unstubAllGlobals());

describe("post-interview analysis request", () => {
  it("keeps end disposition out of the content-only eligibility decision", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await requestEligibilityClassification({
      serializedTranscript: "Participant explains a meaningful budget tradeoff.",
      evidenceIds: ["answer"],
      segmentMap: "answer", participantContext: {},
      interviewMetadata: { end_disposition: "technical_failure" },
    });
    const init = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init[1].body as string);
    expect(JSON.parse(body.input[1].content[0].text)).toMatchObject({
      interview_metadata: null, schema_version: ELIGIBILITY_SCHEMA_VERSION,
    });
    expect(body.text.format.schema.$defs.participantSegment.enum).toEqual(["answer"]);
    expect(body.text.format.schema.required).toContain("participant_claims");
    expect(body.text.format.schema.required).toContain("damaged_segment_ids");
    expect(body.text.format.name).toBe("gfoa_analysis_eligibility");
    const classifier = body.input[0].content[0].text;
    expect(classifier).toContain("Version: wave5-analysis-eligibility-v7");
    expect(classifier).toContain("Only participant turns are shown");
    expect(classifier).toContain("another supported objective");
  });
  it.each([
    ["max_output_tokens", "output token limit reached"],
    ["content_filter", "content filter"],
    [null, "reason unavailable"],
  ])("rejects incomplete responses before JSON parsing (%s)", async (reason, message) => {
    const raw = {
      status: "incomplete", incomplete_details: { reason },
      output: [{ content: [{ type: "output_text", text: reason ? "{" : "{}" }] }],
      usage: { input_tokens: 991, output_tokens: 16384 },
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(raw)));
    const result = await requestPostInterviewAnalysis({
      serializedTranscript: "Test", evidenceIds: ["id"], segmentMap: "test", participantContext: {},
    });
    expect(result).toMatchObject({
      parsed: null, rawResponse: raw, usage: { inputTokens: 991, outputTokens: 16384 },
      errorMessage: expect.stringContaining(String(message)),
    });
  });

  it("sends the locked specification, current prompt, constrained coding, and disposition", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }],
      usage: { input_tokens: 100, output_tokens: 20 },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestPostInterviewAnalysis({
      serializedTranscript: "[0002] participant: Mandatory changes get our attention and we consult our network.",
      evidenceIds: ["answer"],
      segmentMap: "transcript_label=[0002] | segment_id=answer | speaker=participant | is_final=true",
      turns: { participant: [2], interviewer: [1] },
      participantClaims: [{ segment_id: "answer", statement: "Budget timing changed." }],
      participantContext: { government_type: null },
      interviewMetadata: { end_disposition: "technical_failure" },
    });

    expect(result).toMatchObject({ parsed: {}, errorMessage: null, usage: { inputTokens: 100, outputTokens: 20 } });
    const init = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init[1].body as string);
    const schema = body.text.format.schema;
    expect(schema.$defs.participantSegment.enum).toEqual(["answer"]);
    const reference = { $ref: "#/$defs/participantSegment" };
    const properties = schema.properties;
    expect(schema.required).toContain("recap_findings");
    expect(properties.recap_findings.items.properties.interviewer_turn.enum).toEqual([1]);
    expect(properties.recap_findings.items.properties.participant_turn.enum).toEqual([2]);
    expect(properties.objective_results).toMatchObject({ minItems: 6, maxItems: 6 });
    expect(properties.topic_tags.maxItems).toBe(5);
    expect(properties.representative_quotes.maxItems).toBe(3);
    expect(properties.objective_results.items.properties.supporting_segment_ids.items).toEqual(reference);
    expect(properties.topic_tags.items.properties.supporting_segment_ids).toMatchObject({ items: reference, minItems: 1 });
    expect(properties.representative_quotes.items.properties.proposed_segment_ids).toMatchObject({ items: reference, minItems: 1 });
    const instructions = body.input[0].content[0].text;
    const specification = await readFile(path.join(process.cwd(), "docs/locked/03-per-interview-output-specification.md"), "utf8");
    expect(instructions).toContain(specification);
    expect(instructions).toContain(`Version: ${ANALYSIS_PROMPT_VERSION}`);
    expect(instructions).toContain("hide the recap");
    expect(instructions).toContain("A bare yes cannot supply a missing detail");
    expect(instructions).toContain("participant's correction");
    expect(instructions).toContain("evidence gap in limitations");
    expect(body).toMatchObject({ model: "gpt-4o-mini", tools: [], text: { format: { strict: true, type: "json_schema" } } });
    expect(JSON.parse(body.input[1].content[0].text)).toMatchObject({
      participant_claims: [{ segment_id: "answer", statement: "Budget timing changed." }],
      schema_version: STRUCTURED_SCHEMA_VERSION,
      interview_metadata: { end_disposition: "technical_failure" },
    });
    const fields = body.text.format.schema.properties.objective_results.items.properties.structured_fields.items.anyOf;
    const support = fields.filter((field: { properties: { field_name: { enum: string[] } } }) =>
      field.properties.field_name.enum.includes("type_of_support"));
    expect(support).toHaveLength(2);
    expect(support[0].properties.value.enum).toContain("analytical_tool");
    expect(support[0].properties.value.enum).not.toContain("technology, data, analytical_tool");
    expect(support[1].properties.value).toEqual({ type: "null" });
  });

  it("preserves the prior prompt and versions the new instructions consistently", async () => {
    const prior = await readFile(path.join(process.cwd(), "prompts/versions/wave5-post-interview-analysis-v6.md"), "utf8");
    const classifier = await readFile(path.join(process.cwd(), "prompts/versions/wave5-analysis-eligibility-v3.md"), "utf8");
    const current = await readFile(path.join(process.cwd(), "prompts/post-interview-analysis.system.md"), "utf8");
    expect(prior.startsWith("Version: wave5-post-interview-analysis-v6")).toBe(true);
    expect(classifier.startsWith("Version: wave5-analysis-eligibility-v3")).toBe(true);
    expect(current.startsWith(`Version: ${ANALYSIS_PROMPT_VERSION}`)).toBe(true);
    expect(prior).not.toContain("hide the recap");
    expect(current).toContain("Each coded value must be ONE exact permitted token");
  });
});
