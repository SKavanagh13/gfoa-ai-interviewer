import { gateDirectEvidence, resolveRecaps, fieldsWithRecaps } from "@/lib/analysis/recaps";
import { parseAdminStructuredFields, formatAdminStructuredFieldStatus } from "@/lib/admin/structured-fields";
import { describe, expect, it } from "vitest";
import { collectObjectSchemaIssues, postInterviewOutputSchema } from "@/lib/analysis/schema";
import {
  countParticipantWords,
  validateEligibilityModelResult,
  validatePostInterviewOutput,
} from "@/lib/analysis/output-validation";
import {
  CODED_FIELD_VALUE_OPTIONS,
  OBJECTIVES,
  OBJECTIVE_FIELD_NAMES,
} from "@/lib/analysis/constants";
import type { PostInterviewOutput } from "@/lib/analysis/types";
import type { CanonicalTranscriptSegment } from "@/lib/transcript/types";

function segment(
  overrides: Partial<CanonicalTranscriptSegment>,
): CanonicalTranscriptSegment {
  return {
    segmentId: "segment-1",
    interviewId: "interview-1",
    sequenceNumber: 1,
    speaker: "participant",
    text: "The budget timeline changed quickly and it affects how we explain tradeoffs to departments.",
    startTimeMs: 0,
    endTimeMs: 1000,
    providerEventId: "event-1",
    isFinal: true,
    ...overrides,
  };
}

function validOutput(): PostInterviewOutput {
  return {
    overview: {
      overall_summary:
        "The participant described pressure around budget timing, recurring communication challenges, practical tradeoffs, recent change, support needs, and careful adoption.",
      primary_takeaway:
        "The most important thing to understand from this interview is that the participant needs clearer support for explaining tradeoffs.",
      notable_additional_issue: "None identified",
    },
    objective_results: OBJECTIVES.map((objective) => ({
      objective,
      narrative_summary: "Supported summary from the cited segment.",
      coverage: "partially_covered",
      confidence: "moderate",
      structured_fields: OBJECTIVE_FIELD_NAMES[objective].map((fieldName) => ({
        field_name: fieldName,
        value: null,
        value_status: "not_discussed",
      })),
      supporting_segment_ids: ["segment-1"],
    })),
    cross_cutting_themes: {
      key_tension: "No clear cross-cutting tension identified",
      recurring_concern: "No recurring concern identified",
      opportunity_signal: "No opportunity signal identified",
      emerging_signal: "No emerging signal identified",
    },
    topic_tags: [
      {
        label: "Budget communication",
        importance: "primary",
        supporting_segment_ids: ["segment-1"],
      },
    ],
    representative_quotes: [
      {
        quote_text: "The budget timeline changed quickly",
        related_objective: "recent_change",
        reason_selected: "Concise statement of the change.",
        proposed_segment_ids: ["segment-1"],
      },
    ],
    overall_quality: "adequate",
    limitations: null,
    negative_reaction_flag: null,
  };
}

describe("Wave 5 structured output schema", () => {
  it("sets additionalProperties false and requires all object properties", () => {
    expect(collectObjectSchemaIssues(postInterviewOutputSchema)).toEqual([]);
  });

  it("constrains structured field names to the locked objective fields", () => {
    const variants = postInterviewOutputSchema.properties
      .objective_results.items.properties.structured_fields.items.anyOf;
    const fieldNames = [...new Set(variants.flatMap((variant) => variant.properties.field_name.enum))];
    const allowedFieldNames = Object.values(OBJECTIVE_FIELD_NAMES).flat();

    expect(fieldNames).toEqual(allowedFieldNames);
    expect(fieldNames).not.toContain("issue_description");
    expect(fieldNames).not.toContain("revenue_forecast_focus");
    expect(fieldNames).not.toContain("theoretical_approach");
  });

  it("constrains each supported coded value to one exact category and unsupported values to null", () => {
    const variants = postInterviewOutputSchema.properties.objective_results.items
      .properties.structured_fields.items.anyOf;
    for (const [fieldName, options] of Object.entries(CODED_FIELD_VALUE_OPTIONS)) {
      const fields = variants.filter((variant) => variant.properties.field_name.enum.includes(fieldName));
      expect(fields).toHaveLength(2);
      expect(fields[0]).toMatchObject({ properties: {
        value: { type: "string", enum: options },
        value_status: { enum: ["supported"] },
      } });
      expect(fields[1]).toMatchObject({ properties: {
        value: { type: "null" },
        value_status: { enum: ["not_discussed", "unclear"] },
      } });
    }
  });
});

describe("Wave 5 post-interview output validation", () => {
  it("rejects the multi-category support value observed in the failed real interview", () => {
    const output = validOutput();
    output.objective_results[4].structured_fields = [{
      field_name: "type_of_support",
      value: "technology, data, analytical_tool",
      value_status: "supported",
    }];
    const result = validatePostInterviewOutput(output, [segment({})]);
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? [] : result.issues.join(" ")).toContain("unmet_need.type_of_support must be one of");
    expect(output.objective_results[4].structured_fields[0].value).toBe("technology, data, analytical_tool");
  });

  it("preserves uncertainty rather than forcing an adoption category", () => {
    const output = validOutput();
    output.objective_results[5].structured_fields = [{
      field_name: "preferred_adoption_posture", value: null, value_status: "not_discussed",
    }];
    const result = validatePostInterviewOutput(output, [segment({
      text: "Mandatory changes get our attention, and we consult our network.",
    })]);
    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(result.output.objective_results[5].structured_fields[0]).toEqual({
        field_name: "preferred_adoption_posture", value: null, value_status: "not_discussed",
      });
    }
  });

  it("rejects a cited interviewer question even when the participant answer exists", () => {
    const output = validOutput();
    output.objective_results[4].supporting_segment_ids = ["question"];
    const result = validatePostInterviewOutput(output, [
      segment({ segmentId: "question", speaker: "interviewer", text: "What support would help?" }),
      segment({ text: "We need automated projections to reduce reporting work." }),
    ]);
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? [] : result.issues.join(" ")).toContain("must cite participant statements");
    output.objective_results[4].supporting_segment_ids = ["segment-1"];
    expect(validatePostInterviewOutput(output, [segment({})])).toMatchObject({ ok: true });
  });

  it("rejects supported values without substantive coverage or a non-empty value", () => {
    for (const coverage of ["not_covered", "unclear"] as const) {
      const output = validOutput();
      output.objective_results[5].coverage = coverage;
      output.objective_results[5].structured_fields[0] = {
        field_name: "primary_attention_trigger", value: "Mandatory changes", value_status: "supported",
      };
      expect(validatePostInterviewOutput(output, [segment({})])).toMatchObject({ ok: false });
    }
    for (const value of [null, ""]) {
      const output = validOutput();
      output.objective_results[0].structured_fields[0] = {
        field_name: "primary_current_issue", value, value_status: "supported",
      };
      expect(validatePostInterviewOutput(output, [segment({})])).toMatchObject({ ok: false });
    }
  });

  it("requires participant evidence for tags and quote proposals", () => {
    const output = validOutput();
    output.topic_tags[0].supporting_segment_ids = [];
    output.representative_quotes[0].proposed_segment_ids = [];
    expect(validatePostInterviewOutput(output, [segment({})])).toMatchObject({ ok: false });
    output.topic_tags[0].supporting_segment_ids = ["question"];
    output.representative_quotes[0].proposed_segment_ids = ["question"];
    expect(validatePostInterviewOutput(output, [segment({}), segment({
      segmentId: "question", speaker: "interviewer",
    })])).toMatchObject({ ok: false });
  });
  it("accepts exactly one result for each locked objective", () => {
    expect(validatePostInterviewOutput(validOutput(), [segment({})])).toMatchObject({
      ok: true,
    });
  });

  it("rejects missing, duplicate, and extra objective results", () => {
    const missing = validOutput();
    missing.objective_results = missing.objective_results.slice(0, 5);
    expect(validatePostInterviewOutput(missing, [segment({})])).toMatchObject({
      ok: false,
    });

    const duplicate = validOutput();
    duplicate.objective_results[1] = {
      ...duplicate.objective_results[0],
    };
    expect(validatePostInterviewOutput(duplicate, [segment({})])).toMatchObject({
      ok: false,
    });
  });

  it("rejects unsupported objective field names and unsupported non-null values", () => {
    const output = validOutput();
    output.objective_results[0].structured_fields.push({
      field_name: "invented_field",
      value: "invented value",
      value_status: "supported",
    });
    output.objective_results[1].structured_fields[0] = {
      field_name: OBJECTIVE_FIELD_NAMES.enduring_concern[0],
      value: "unsupported value",
      value_status: "not_discussed",
    };

    const result = validatePostInterviewOutput(output, [segment({})]);
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? [] : result.issues.join(" ")).toContain("unsupported");
  });

  it("rejects free text in coded structured fields", () => {
    const output = validOutput();
    output.objective_results[0].structured_fields = [
      {
        field_name: "status",
        value: "needs to balance for adequate funding",
        value_status: "supported",
      },
    ];

    const result = validatePostInterviewOutput(output, [segment({})]);

    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? [] : result.issues.join(" ")).toContain(
      "current_issue.status must be one of",
    );
  });

  it("accepts exact approved values in coded structured fields", () => {
    const output = validOutput();
    output.objective_results[0].structured_fields = [
      {
        field_name: "status",
        value: "unclear",
        value_status: "supported",
      },
      {
        field_name: "evidence_basis",
        value: "direct_experience",
        value_status: "supported",
      },
    ];

    expect(validatePostInterviewOutput(output, [segment({})])).toMatchObject({
      ok: true,
    });
    expect(CODED_FIELD_VALUE_OPTIONS.status).toContain("recurring");
  });

  it("normalizes formatting variants for approved coded structured values", () => {
    const output = validOutput();
    output.objective_results[3].structured_fields = [
      {
        field_name: "expected_duration",
        value: "not discussed",
        value_status: "supported",
      },
      {
        field_name: "type_of_change",
        value: "Community Expectations",
        value_status: "supported",
      },
    ];

    const result = validatePostInterviewOutput(output, [segment({})]);

    expect(result).toMatchObject({ ok: true });
    if (!result.ok) {
      return;
    }
    expect(result.output.objective_results[3].structured_fields).toEqual([
      {
        field_name: "expected_duration",
        value: "not_discussed",
        value_status: "supported",
      },
      {
        field_name: "type_of_change",
        value: "community_expectations",
        value_status: "supported",
      },
    ]);
    expect(output.objective_results[3].structured_fields[0]?.value).toBe(
      "not discussed",
    );
  });

  it("normalizes known cross-field aliases for coded structured values", () => {
    const output = validOutput();
    output.objective_results[3].structured_fields = [
      {
        field_name: "expected_duration",
        value: "likely_to_persist",
        value_status: "supported",
      },
    ];

    const result = validatePostInterviewOutput(output, [segment({})]);

    expect(result).toMatchObject({ ok: true });
    if (!result.ok) {
      return;
    }
    expect(result.output.objective_results[3].structured_fields).toEqual([
      {
        field_name: "expected_duration",
        value: "continuing",
        value_status: "supported",
      },
    ]);
  });

  it("caps representative quote proposals at the allowed maximum", () => {
    const output = validOutput();
    output.representative_quotes = [
      {
        quote_text: "The budget timeline changed quickly",
        related_objective: "recent_change",
        reason_selected: "Shows the recent change.",
        proposed_segment_ids: ["segment-1"],
      },
      {
        quote_text: "it affects how we explain tradeoffs",
        related_objective: "theory_vs_practice",
        reason_selected: "Shows the practical tradeoff.",
        proposed_segment_ids: ["segment-1"],
      },
      {
        quote_text: "departments",
        related_objective: "unmet_need",
        reason_selected: "Shows who is affected.",
        proposed_segment_ids: ["segment-1"],
      },
      {
        quote_text: "ignored extra quote",
        related_objective: null,
        reason_selected: "Exceeds the proposal cap.",
        proposed_segment_ids: ["segment-1"],
      },
    ];

    const result = validatePostInterviewOutput(output, [segment({})]);

    expect(result).toMatchObject({ ok: true });
    if (!result.ok) {
      return;
    }
    expect(result.output.representative_quotes).toHaveLength(3);
    expect(result.output.representative_quotes.map((quote) => quote.quote_text)).toEqual([
      "The budget timeline changed quickly",
      "it affects how we explain tradeoffs",
      "departments",
    ]);
    expect(output.representative_quotes).toHaveLength(4);
  });

  it("requires cited segment IDs to exist and be final", () => {
    const output = validOutput();
    output.objective_results[0].supporting_segment_ids = ["missing-segment"];
    expect(validatePostInterviewOutput(output, [segment({})])).toMatchObject({
      ok: false,
    });

    expect(
      validatePostInterviewOutput(validOutput(), [segment({ isFinal: false })]),
    ).toMatchObject({ ok: false });
  });
});

describe("Wave 5 eligibility validation", () => {
  it("does not accept eligibility supported only by an interviewer question", () => {
    expect(validateEligibilityModelResult({
      eligible: true, supporting_objective: "unmet_need", supporting_segment_ids: ["question"],
      damaged_segment_ids: [], participant_claims: [{ segment_id: "question", statement: "The budget process changed quickly." }],
      rationale: "The question asks about useful support.",
    }, [segment({ segmentId: "question", speaker: "interviewer" })])).toMatchObject({ ok: false });
  });
  it("counts only finalized participant words", () => {
    expect(
      countParticipantWords([
        segment({ speaker: "participant", text: "one two three" }),
        segment({ speaker: "interviewer", text: "one two three four" }),
        segment({ speaker: "participant", text: "ignored", isFinal: false }),
      ]),
    ).toBe(3);
  });

  it.each([
    { segment_id: "segment-1", statement: " " },
    { segment_id: "missing", statement: "An unsupported finding" },
    { segment_id: "question", statement: "The interviewer suggested this." },
  ])("rejects invalid participant claims %o", claim => {
    expect(validateEligibilityModelResult({
      eligible: true, supporting_objective: "current_issue",
      damaged_segment_ids: [], participant_claims: [claim], supporting_segment_ids: ["segment-1"],
      rationale: "The claim is invalid.",
    }, [segment({}), segment({ segmentId: "question", speaker: "interviewer" })]).ok).toBe(false);
  });

  it("accepts classifier eligibility only with objective and canonical evidence", () => {
    expect(
      validateEligibilityModelResult(
        {
          eligible: true,
          supporting_objective: "current_issue",
          damaged_segment_ids: [], participant_claims: [{ segment_id: "segment-1", statement: "The budget process changed quickly." }],
          supporting_segment_ids: ["segment-1"],
          rationale: "The participant explains why the issue matters.",
        },
        [segment({})],
      ),
    ).toMatchObject({ ok: true });

    expect(
      validateEligibilityModelResult(
        {
          eligible: true,
          supporting_objective: null,
          damaged_segment_ids: [], participant_claims: [],
          supporting_segment_ids: [],
          rationale: "Word count alone is enough.",
        },
        [segment({})],
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("automatic recap evidence", () => {
  const turns = [
    segment({ sequenceNumber: 1, speaker: "interviewer", segmentId: "recap", text: "You test ideas locally." }),
    segment({ sequenceNumber: 2, text: "We test ... [garbled]" }),
  ];
  const proposal = {
    participant_turn: 2, interviewer_turn: 1, objective: "innovation_orientation",
    source: "partial_with_recap", statement: "May test ideas locally.",
  };
  it("retains separate qualified findings without changing direct fields", () => {
    const result = resolveRecaps([proposal], turns, ["segment-1"], ["segment-1"]);
    expect(resolveRecaps([proposal], turns, ["segment-1"], [])).toEqual([]);
    expect(result[0]).toMatchObject({ weight: "moderate", interviewer_segment_id: "recap", participant_segment_id: "segment-1" });
    const fields = fieldsWithRecaps([], "innovation_orientation", result);
    expect(fieldsWithRecaps([], "current_issue", result)).toEqual([]);
    const [entry] = parseAdminStructuredFields(fields);
    expect(formatAdminStructuredFieldStatus(entry.valueStatus)).toContain("Moderate weight");
    expect(entry.value).toBe(proposal.statement);
  });
  it("clears unsupported direct codes without losing the supplemental evidence", () => {
    const output = validOutput();
    const row = output.objective_results[5];
    row.coverage = "partially_covered";
    row.supporting_segment_ids = [];
    row.structured_fields[0] = { field_name: "primary_attention_trigger", value: "Trials", value_status: "supported" };
    const gated = gateDirectEvidence({ ...output, recap_findings: [proposal] });
    expect(gated).toMatchObject({ recap_findings: [proposal] });
    const result = validatePostInterviewOutput(gated, [segment({})]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.output.objective_results[5].coverage).toBe("unclear");
      expect(result.output.objective_results[5].structured_fields[0]).toMatchObject({ value_status: "unclear", value: null });
    }
    expect(row.structured_fields[0].value).toBe("Trials");
  });
  it("caps uncorroborated evidence at low weight and rejects invalid sources", () => {
    expect(resolveRecaps([proposal], turns, [], ["segment-1"])[0]).toMatchObject({ source: "recap_only", weight: "low" });
    expect(resolveRecaps([{ ...proposal, source: "recap_only" }], turns, ["segment-1"], ["segment-1"])[0].weight).toBe("low");
    expect(resolveRecaps([{ ...proposal, interviewer_turn: 2 }, { ...proposal, participant_turn: 3 }], turns, [], ["segment-1"])).toEqual([]);
    expect(resolveRecaps([proposal], [{ ...turns[0], isFinal: false }, turns[1]], [], ["segment-1"])).toEqual([]);
  });
});
