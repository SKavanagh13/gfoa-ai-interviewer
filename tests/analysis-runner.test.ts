import { qualifyRecaps, repeatsDirect } from "@/lib/analysis/split-analysis";
import { describe, expect, it, vi } from "vitest";
import { compareInterview, validPilotIds } from "@/scripts/analysis-pilot";
import {
  drainPendingAnalysisQueueWithDependencies,
  enqueuePostInterviewAnalysisWithDependencies,
  processPendingAnalysisRunWithDependencies,
  runPostInterviewAnalysisWithDependencies,
  type PostInterviewAnalysisRunnerDependencies,
} from "@/lib/analysis/runner";
import { OBJECTIVES, OBJECTIVE_FIELD_NAMES, ANALYSIS_PROMPT_VERSION, STRUCTURED_SCHEMA_VERSION, OUTPUT_SPECIFICATION_VERSION } from "@/lib/analysis/constants";
import type { PendingAnalysisRunRecord } from "@/lib/analysis/repository";
import type { PostInterviewOutput } from "@/lib/analysis/types";
import type { CanonicalTranscriptSegment } from "@/lib/transcript/types";

vi.mock("server-only", () => ({}));

function participantSegment(text: string): CanonicalTranscriptSegment {
  return {
    segmentId: "segment-1",
    interviewId: "interview-1",
    sequenceNumber: 1,
    speaker: "participant",
    text,
    startTimeMs: 0,
    endTimeMs: 1000,
    providerEventId: "event-1",
    isFinal: true,
  };
}

function longParticipantText() {
  return [
    "The budget process changed quickly this year and it affected how departments understood tradeoffs.",
    "We had to explain why timing mattered, what constraints were real, and what support would help.",
    "The biggest issue was not one decision but the pressure to make practical choices with incomplete context.",
  ].join(" ");
}

function validOutput(): PostInterviewOutput {
  return {
    overview: {
      overall_summary:
        "The participant described budget timing pressure, recurring communication challenges, practical tradeoffs, recent change, support needs, and careful adoption.",
      primary_takeaway:
        "The most important thing to understand from this interview is that practical support must help explain tradeoffs.",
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
    topic_tags: [],
    representative_quotes: [
      {
        quote_text: "The budget process changed quickly this year",
        related_objective: "recent_change",
        reason_selected: "Shows the recent change.",
        proposed_segment_ids: ["segment-1"],
      },
    ],
    overall_quality: "adequate",
    limitations: null,
    negative_reaction_flag: null,
  };
}

function createDependencies(
  overrides: Partial<PostInterviewAnalysisRunnerDependencies> = {},
) {
  const calls = {
    recordEligibility: [] as Array<{
      eligibility: string;
      supportingObjective: string | null;
    }>,
    createPendingAnalysisRun: [] as Array<{
      interviewId: string;
      analysisModel: string;
    }>,
    markAnalysisRunFailed: [] as Array<{
      analysisId: string;
      errorMessage: string;
      estimatedAnalysisCostUsd: number | null | undefined;
    }>,
    persistSucceededAnalysis: [] as Array<{
      analysisId: string;
      estimatedAnalysisCostUsd: number | null;
    }>,
    loadPendingAnalysisRuns: [] as number[],
    loadPendingAnalysisRun: [] as string[],
    loadPendingAnalysisRunForInterview: [] as string[],
    eligibilityRequests: 0,
    analysisRequests: 0,
  };
  let runCount = 0;
  const pendingRuns = new Map<
    string,
    PendingAnalysisRunRecord
  >();

  const dependencies: PostInterviewAnalysisRunnerDependencies = {
    analysisModel: "gpt-4o-mini",
    repository: {
      async loadInterviewForAnalysis() {
        return {
          interviewId: "interview-1",
          transcriptStatus: "stable",
          participantContext: {
            government_type: null,
            state_or_region: null,
            organization_size_band: null,
            experience_band: null,
          },
        };
      },
      async loadCanonicalTranscriptSegments() {
        return [participantSegment(longParticipantText())];
      },
      async recordEligibility(decision) {
        calls.recordEligibility.push({
          eligibility: decision.eligibility,
          supportingObjective: decision.supportingObjective,
        });
      },
      async createPendingAnalysisRun(input) {
        calls.createPendingAnalysisRun.push(input);
        runCount += 1;
        const analysisId = `analysis-${runCount}`;
        pendingRuns.set(analysisId, {
          analysisId,
          interviewId: input.interviewId,
          analysisModel: input.analysisModel,
          analysisPromptVersion: ANALYSIS_PROMPT_VERSION,
          structuredSchemaVersion: STRUCTURED_SCHEMA_VERSION,
          outputSpecificationVersion: OUTPUT_SPECIFICATION_VERSION,
        });
        return analysisId;
      },
      async loadPendingAnalysisRuns(limit) {
        calls.loadPendingAnalysisRuns.push(limit);
        return Array.from(pendingRuns.values()).slice(0, limit);
      },
      async loadPendingAnalysisRun(analysisId) {
        calls.loadPendingAnalysisRun.push(analysisId);
        return pendingRuns.get(analysisId) ?? null;
      },
      async loadPendingAnalysisRunForInterview(interviewId) {
        calls.loadPendingAnalysisRunForInterview.push(interviewId);
        return (
          Array.from(pendingRuns.values()).find(
            (run) => run.interviewId === interviewId,
          ) ?? null
        );
      },
      async markAnalysisRunFailed(analysisId, values) {
        pendingRuns.delete(analysisId);
        calls.markAnalysisRunFailed.push({
          analysisId,
          errorMessage: values.errorMessage,
          estimatedAnalysisCostUsd: values.estimatedAnalysisCostUsd,
        });
      },
      async persistSucceededAnalysis(input) {
        pendingRuns.delete(input.analysisId);
        calls.persistSucceededAnalysis.push({
          analysisId: input.analysisId,
          estimatedAnalysisCostUsd: input.estimatedAnalysisCostUsd,
        });
      },
    },
    async requestEligibilityClassification() {
      calls.eligibilityRequests += 1;
      return {
        parsed: {
          eligible: true,
          supporting_objective: "current_issue",
          damaged_segment_ids: [], participant_claims: [{ segment_id: "segment-1", statement: "The budget process changed quickly." }],
          supporting_segment_ids: ["segment-1"],
          rationale: "The participant explains a central point and why it matters.",
        },
        rawResponse: {},
        usage: { inputTokens: 0, outputTokens: 0 },
        refusal: null,
        errorMessage: null,
      };
    },
    async requestRecovery() { throw new Error("Unexpected recovery"); },
    async requestPostInterviewAnalysis() {
      calls.analysisRequests += 1;
      return {
        parsed: validOutput(),
        rawResponse: {},
        usage: { inputTokens: null, outputTokens: null },
        refusal: null,
        errorMessage: null,
      };
    },
    ...overrides,
  };

  return { calls, dependencies };
}

describe("Wave 5 analysis runner", () => {
  it("allows a single retry, four-case comparison or thirteen-case expansion", () => {
    const ids = [1, 2, 3, 4].map(n => "aaaaaaaa-1111-1111-1111-11111111111" + n);
    expect(validPilotIds(ids)).toBe(true);
    expect(validPilotIds(Array.from({ length: 13 }, (_, i) => ids[0].slice(0, -1) + i.toString(16)))).toBe(true);
    expect(validPilotIds(ids.slice(0, 1))).toBe(true);
    expect(validPilotIds(ids.slice(0, 2))).toBe(false);
    expect(validPilotIds([...ids.slice(0, 3), ids[0].toUpperCase()])).toBe(false);
    expect(validPilotIds(["invalid"])).toBe(false);
  });
  it("compares both models on one transcript without touching stored runs or eligibility", async () => {
    const { dependencies, calls } = createDependencies();
    const load = vi.spyOn(dependencies.repository, "loadCanonicalTranscriptSegments");
    const comparison = await compareInterview("interview-1", dependencies.repository, () => ({
      requestRecovery: async () => { throw new Error("Unexpected recap request"); },
      async requestEligibilityClassification(input) {
        return { ...await dependencies.requestEligibilityClassification(input),
          usage: { inputTokens: null, outputTokens: null } };
      },
      async requestPostInterviewAnalysis(input) {
        const response = await dependencies.requestPostInterviewAnalysis(input);
        return { ...response, usage: { inputTokens: 1000, outputTokens: 1000 } };
      },
    }));
    expect(load).toHaveBeenCalledTimes(1);
    expect(comparison.runs.map(run => run.model)).toEqual(["gpt-4o-mini", "gpt-5.4-mini-2026-03-17"]);
    for (const run of comparison.runs) {
      expect(run.status).toBe("succeeded");
      expect(run.estimatedUsd).toBeNull(); // Eligibility usage is unknown.
      expect(run.review.participantClaims).toEqual([{ segment_id: "segment-1", statement: "The budget process changed quickly." }]);
      expect(run.review.output).toMatchObject({
        objective_results: validOutput().objective_results,
        representative_quotes: [{ verification_status: "accepted" }],
      });
    }
    expect(calls.recordEligibility).toHaveLength(0);
    expect(calls.createPendingAnalysisRun).toHaveLength(0);
    expect(calls.markAnalysisRunFailed).toHaveLength(0);
    expect(calls.persistSucceededAnalysis).toHaveLength(0);
  });

  it("requires matching participant text for partial support and deduplicates one damaged turn", () => {
    const turns = [
      participantSegment("We need practical guidance ..."),
      { ...participantSegment("Practical guidance for staff."), speaker: "interviewer" as const, sequenceNumber: 2, segmentId: "recap" },
    ];
    const item = {
      participant_turn: 1, interviewer_turn: 2, source: "partial_with_recap",
      participant_fragment: "practical guidance", statement: "May need practical guidance for staff.",
    };
    expect(repeatsDirect("Budgeting and economic pressure affect quality of work", ["Economic pressure on the budget affects quality of work."])).toBe(true);
    expect(qualifyRecaps({ recap_findings: [item] }, turns, [item.statement])).toEqual([]);
    expect(qualifyRecaps({ recap_findings: [item] }, [turns[0], { ...turns[1], text: "You mentioned staffing. Do you need practical guidance?" }]))
      .toMatchObject([{ source: "recap_only" }]);
    expect(qualifyRecaps({ recap_findings: [item, item] }, turns)).toEqual([item]);
    expect(qualifyRecaps({ recap_findings: [{ ...item, statement: "May try small trials." }] }, turns))
      .toMatchObject([{ source: "recap_only" }]);
  });

  it.each([false, true])("isolates direct findings with recovery failure=%s", async (failure) => {
    const { dependencies } = createDependencies();
    dependencies.repository.loadCanonicalTranscriptSegments = async () => [
      participantSegment(longParticipantText()),
      { ...participantSegment("garbled"), segmentId: "bad", sequenceNumber: 2, providerEventId: "bad" },
      { ...participantSegment("You test ideas locally."), segmentId: "recap", sequenceNumber: 3,
        providerEventId: "recap", speaker: "interviewer" },
    ];
    const recovery = vi.fn();
    const result = await compareInterview("interview-1", dependencies.repository, () => ({
      async requestEligibilityClassification(input) {
        const response = await dependencies.requestEligibilityClassification(input);
        return { ...response, parsed: { ...response.parsed as object, damaged_segment_ids: ["bad"] } };
      },
      async requestPostInterviewAnalysis(input) {
        expect(input.serializedTranscript).not.toContain("test ideas locally");
        return dependencies.requestPostInterviewAnalysis(input);
      },
      async requestRecovery(input) {
        recovery(input.serializedTranscript);
        if (failure) throw new Error("Recovery unavailable");
        const response = await dependencies.requestPostInterviewAnalysis(input);
        return { ...response, parsed: { objective_results: [], recap_findings: [{
          participant_turn: 2, interviewer_turn: 3, objective: "innovation_orientation",
          statement: "May test ideas locally.", participant_fragment: "test ideas locally", source: "partial_with_recap",
        }] } };
      },
    }));
    expect(recovery).toHaveBeenCalledTimes(2);
    expect(recovery).toHaveBeenCalledWith(expect.stringContaining("test ideas locally"));
    for (const run of result.runs) {
      expect(run.review.output).toMatchObject({
        objective_results: validOutput().objective_results,
        recap_findings: failure ? [] : [{ source: "recap_only", weight: "low" }],
        ...(failure ? { limitations: expect.stringContaining("recovery was unavailable") } : {}),
      });
      expect(run.usage).toHaveLength(3);
    }
  });

  it("keeps a failed pilot assessment separate from the other model", async () => {
    const { dependencies, calls } = createDependencies();
    const comparison = await compareInterview("interview-1", dependencies.repository, model => ({
      requestRecovery: async () => { throw new Error("Unexpected recap request"); },
      async requestEligibilityClassification(input) {
        const response = await dependencies.requestEligibilityClassification(input);
        return { ...response, parsed: model === "gpt-4o-mini" ? null : response.parsed,
          usage: { inputTokens: 1000, outputTokens: 1000 } };
      },
      async requestPostInterviewAnalysis(input) {
        return { ...await dependencies.requestPostInterviewAnalysis(input),
          usage: { inputTokens: 1000, outputTokens: 1000 } };
      },
    }));
    expect(comparison.runs.map(run => [run.status, run.estimatedUsd])).toEqual([
      ["failed", 0.00075], ["succeeded", 0.0105],
    ]);
    expect(calls.analysisRequests).toBe(1);
    expect(calls.recordEligibility).toHaveLength(0);
  });

  it.each([
    { analysisPromptVersion: "wave5-post-interview-analysis-v4" },
    { structuredSchemaVersion: "wave5-post-interview-output-v3" },
    { outputSpecificationVersion: "obsolete-specification" },
    { analysisModel: "different-model" },
  ])("rejects obsolete queued metadata without attributing current output to an old run: %j", async (obsolete) => {
    const base = createDependencies();
    base.dependencies.repository.loadPendingAnalysisRun = async () => ({
      analysisId: "old-pending", interviewId: "interview-1", analysisModel: "gpt-4o-mini",
      analysisPromptVersion: ANALYSIS_PROMPT_VERSION,
      structuredSchemaVersion: STRUCTURED_SCHEMA_VERSION,
      outputSpecificationVersion: OUTPUT_SPECIFICATION_VERSION,
      ...obsolete,
    });
    const result = await processPendingAnalysisRunWithDependencies("old-pending", base.dependencies);
    expect(result).toMatchObject({ status: "failed", analysisId: "old-pending" });
    expect(base.calls.eligibilityRequests).toBe(0);
    expect(base.calls.analysisRequests).toBe(0);
    expect(base.calls.persistSucceededAnalysis).toHaveLength(0);
    expect(base.calls.markAnalysisRunFailed[0].errorMessage).toContain("Queue a new analysis run");
  });

  it("passes technical failure metadata to the analysis without excluding useful content", async () => {
    const base = createDependencies();
    base.dependencies.repository.loadInterviewForAnalysis = async () => ({
      interviewId: "interview-1", transcriptStatus: "stable", endDisposition: "technical_failure",
      participantContext: {},
    });
    const model = vi.fn(async () => ({
      parsed: validOutput(), rawResponse: {}, usage: { inputTokens: null, outputTokens: null },
      refusal: null, errorMessage: null,
    }));
    base.dependencies.requestPostInterviewAnalysis = model;
    expect(await runPostInterviewAnalysisWithDependencies("interview-1", base.dependencies)).toMatchObject({ status: "succeeded" });
    expect(model).toHaveBeenCalledWith(expect.objectContaining({
      interviewMetadata: { end_disposition: "technical_failure" },
    }));
  });

  it("does not persist partial results when a real-interview-style support code is invalid", async () => {
    const output = validOutput();
    output.objective_results[4].structured_fields[1] = {
      field_name: "type_of_support", value: "technology, data, analytical_tool", value_status: "supported",
    };
    const base = createDependencies({ requestPostInterviewAnalysis: async () => ({
      parsed: output, rawResponse: { rejected_code: "technology, data, analytical_tool" },
      usage: { inputTokens: 100, outputTokens: 50 }, refusal: null, errorMessage: null,
    }) });
    expect(await runPostInterviewAnalysisWithDependencies("interview-1", base.dependencies)).toMatchObject({ status: "failed" });
    expect(base.calls.persistSucceededAnalysis).toHaveLength(0);
    expect(base.calls.markAnalysisRunFailed[0].errorMessage).toContain("unmet_need.type_of_support");
  });
  it("does not begin analysis for unstable transcripts", async () => {
    const { calls, dependencies } = createDependencies({
      repository: {
        ...createDependencies().dependencies.repository,
        async loadInterviewForAnalysis() {
          return {
            interviewId: "interview-1",
            transcriptStatus: "stabilizing",
            participantContext: {},
          };
        },
      },
    });

    await expect(
      runPostInterviewAnalysisWithDependencies("interview-1", dependencies),
    ).resolves.toMatchObject({ status: "failed" });
    expect(calls.eligibilityRequests).toBe(0);
    expect(calls.createPendingAnalysisRun).toHaveLength(0);
  });

  it("records ineligible and does not create a run below 40 participant words", async () => {
    const base = createDependencies();
    const dependencies: PostInterviewAnalysisRunnerDependencies = {
      ...base.dependencies,
      repository: {
        ...base.dependencies.repository,
        async loadCanonicalTranscriptSegments() {
          return [participantSegment("too short")];
        },
      },
    };

    const result = await runPostInterviewAnalysisWithDependencies(
      "interview-1",
      dependencies,
    );

    expect(result).toMatchObject({ status: "ineligible" });
    expect(base.calls.recordEligibility).toHaveLength(1);
    expect(base.calls.createPendingAnalysisRun).toHaveLength(0);
  });

  it("rejects interviewer citations without recording insufficient content", async () => {
    const base = createDependencies();
    const { dependencies, calls } = base;
    dependencies.repository.loadCanonicalTranscriptSegments = async () => [
      { ...participantSegment("What changed?"), speaker: "interviewer", segmentId: "question" },
      { ...participantSegment(longParticipantText()), sequenceNumber: 2, providerEventId: "event-2" },
    ];
    const classify = dependencies.requestEligibilityClassification;
    dependencies.requestEligibilityClassification = async input => {
      expect(input.serializedTranscript).not.toContain("What changed?");
      expect(input.serializedTranscript).toContain("[0002] participant:");
      expect(input.segmentMap).not.toContain("segment_id=question");
      expect(input.evidenceIds).toEqual(["segment-1"]);
      const response = await classify(input);
      return { ...response, parsed: {
        eligible: true, supporting_objective: "current_issue",
        damaged_segment_ids: [], participant_claims: [{ segment_id: "segment-1", statement: "The budget process changed quickly." }], supporting_segment_ids: ["question"], rationale: "Invalid evidence",
      } };
    };
    await enqueuePostInterviewAnalysisWithDependencies("interview-1", dependencies);
    const result = await processPendingAnalysisRunWithDependencies("analysis-1", dependencies);
    expect(result).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("not interviewer") });
    expect(calls.recordEligibility).toHaveLength(0);
    expect(calls.markAnalysisRunFailed).toHaveLength(1);
    expect(calls.analysisRequests).toBe(0);
  });

  it("withholds interviewer turns from direct analysis but excludes unusable citations", async () => {
    const { dependencies, calls } = createDependencies();
    dependencies.repository.loadCanonicalTranscriptSegments = async () => [
      participantSegment(longParticipantText()),
      { ...participantSegment("Uh"), segmentId: "fragment", sequenceNumber: 2, providerEventId: "b" },
      { ...participantSegment("You ran a trial."), segmentId: "recap", sequenceNumber: 3,
        providerEventId: "c", speaker: "interviewer" },
    ];
    const analyze = dependencies.requestPostInterviewAnalysis;
    dependencies.requestPostInterviewAnalysis = async input => {
      expect(input.serializedTranscript).not.toContain("You ran a trial.");
      expect(input.evidenceIds).toEqual(["segment-1"]);
      expect(input.participantClaims).toEqual([{ segment_id: "segment-1", statement: "The budget process changed quickly." }]);
      expect(input.segmentMap).not.toContain("fragment");
      const output = validOutput();
      output.objective_results[0].supporting_segment_ids = ["fragment"];
      return { ...await analyze(input), parsed: output };
    };
    const result = await runPostInterviewAnalysisWithDependencies("interview-1", dependencies);
    expect(result).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("fragment") });
    expect(calls.persistSucceededAnalysis).toHaveLength(0);
  });

  it("does not classify a corrupt transcript as short", async () => {
    const { dependencies, calls } = createDependencies();
    dependencies.repository.loadCanonicalTranscriptSegments = async () => [
      { ...participantSegment(longParticipantText()), isFinal: false },
    ];
    await expect(runPostInterviewAnalysisWithDependencies("interview-1", dependencies))
      .resolves.toMatchObject({ status: "failed" });
    expect(calls.recordEligibility).toHaveLength(0);
    expect(calls.eligibilityRequests).toBe(0);
  });

  it("does not mark an interview ineligible when the classifier request fails", async () => {
    const base = createDependencies({
      async requestEligibilityClassification() {
        return {
          parsed: null,
          rawResponse: { error: { message: "rate limited" } },
          usage: { inputTokens: null, outputTokens: null },
          refusal: null,
          errorMessage: "rate limited",
        };
      },
    });

    const result = await runPostInterviewAnalysisWithDependencies(
      "interview-1",
      base.dependencies,
    );

    expect(result).toEqual({
      status: "failed",
      errorMessage: "rate limited",
    });
    expect(base.calls.recordEligibility).toHaveLength(0);
    expect(base.calls.createPendingAnalysisRun).toHaveLength(0);
  });

  it("creates a pending analysis run only after eligible stable transcripts", async () => {
    const base = createDependencies();

    await expect(
      runPostInterviewAnalysisWithDependencies("interview-1", base.dependencies),
    ).resolves.toMatchObject({ status: "succeeded", analysisId: "analysis-1" });

    expect(base.calls.recordEligibility).toHaveLength(1);
    expect(base.calls.createPendingAnalysisRun).toEqual([
      { interviewId: "interview-1", analysisModel: "gpt-4o-mini" },
    ]);
    expect(base.calls.persistSucceededAnalysis).toHaveLength(1);
  });

  it("queues stable interviews without model calls", async () => {
    const base = createDependencies();

    await expect(
      enqueuePostInterviewAnalysisWithDependencies(
        "interview-1",
        base.dependencies,
      ),
    ).resolves.toEqual({ status: "queued", analysisId: "analysis-1" });

    expect(base.calls.createPendingAnalysisRun).toEqual([
      { interviewId: "interview-1", analysisModel: "gpt-4o-mini" },
    ]);
    expect(base.calls.eligibilityRequests).toBe(0);
    expect(base.calls.analysisRequests).toBe(0);
  });

  it("reuses an existing pending run when queueing an interview twice", async () => {
    const base = createDependencies();

    await enqueuePostInterviewAnalysisWithDependencies(
      "interview-1",
      base.dependencies,
    );
    await expect(
      enqueuePostInterviewAnalysisWithDependencies(
        "interview-1",
        base.dependencies,
      ),
    ).resolves.toEqual({ status: "queued", analysisId: "analysis-1" });

    expect(base.calls.createPendingAnalysisRun).toHaveLength(1);
    expect(base.calls.loadPendingAnalysisRunForInterview).toEqual([
      "interview-1",
      "interview-1",
    ]);
  });

  it("does not queue unstable interviews", async () => {
    const base = createDependencies();
    const dependencies: PostInterviewAnalysisRunnerDependencies = {
      ...base.dependencies,
      repository: {
        ...base.dependencies.repository,
        async loadInterviewForAnalysis() {
          return {
            interviewId: "interview-1",
            transcriptStatus: "stabilizing",
            participantContext: {},
          };
        },
      },
    };

    await expect(
      enqueuePostInterviewAnalysisWithDependencies(
        "interview-1",
        dependencies,
      ),
    ).resolves.toMatchObject({ status: "failed" });
    expect(base.calls.createPendingAnalysisRun).toHaveLength(0);
  });

  it("processes an existing pending analysis run", async () => {
    const base = createDependencies();
    await enqueuePostInterviewAnalysisWithDependencies(
      "interview-1",
      base.dependencies,
    );

    await expect(
      processPendingAnalysisRunWithDependencies("analysis-1", base.dependencies),
    ).resolves.toEqual({ status: "succeeded", analysisId: "analysis-1" });

    expect(base.calls.loadPendingAnalysisRun).toEqual(["analysis-1"]);
    expect(base.calls.createPendingAnalysisRun).toHaveLength(1);
    expect(base.calls.persistSucceededAnalysis).toHaveLength(1);
  });

  it("marks a queued run failed when eligibility is insufficient", async () => {
    const base = createDependencies();
    const dependencies: PostInterviewAnalysisRunnerDependencies = {
      ...base.dependencies,
      repository: {
        ...base.dependencies.repository,
        async loadCanonicalTranscriptSegments() {
          return [participantSegment("too short")];
        },
      },
    };
    await enqueuePostInterviewAnalysisWithDependencies(
      "interview-1",
      dependencies,
    );

    await expect(
      processPendingAnalysisRunWithDependencies("analysis-1", dependencies),
    ).resolves.toMatchObject({ status: "ineligible" });

    expect(base.calls.markAnalysisRunFailed).toEqual([
      {
        analysisId: "analysis-1",
        errorMessage:
          "Interview is not eligible for analysis: Fewer than 40 finalized participant-spoken words.",
        estimatedAnalysisCostUsd: undefined,
      },
    ]);
    expect(base.calls.analysisRequests).toBe(0);
  });

  it("drains pending analysis runs in a bounded batch", async () => {
    const base = createDependencies();
    await enqueuePostInterviewAnalysisWithDependencies(
      "interview-1",
      base.dependencies,
    );
    await enqueuePostInterviewAnalysisWithDependencies(
      "interview-2",
      base.dependencies,
    );

    const result = await drainPendingAnalysisQueueWithDependencies(
      { limit: 1 },
      base.dependencies,
    );

    expect(result).toMatchObject({
      processed: 1,
      succeeded: 1,
      failed: 0,
      ineligible: 0,
    });
    expect(base.calls.loadPendingAnalysisRuns).toEqual([1]);
    expect(base.calls.persistSucceededAnalysis.map((call) => call.analysisId)).toEqual([
      "analysis-1",
    ]);
  });

  it("persists analysis estimated cost from response usage", async () => {
    const base = createDependencies({
      async requestPostInterviewAnalysis() {
        return {
          parsed: validOutput(),
          rawResponse: {},
          usage: { inputTokens: 1_000_000, outputTokens: 500_000 },
          refusal: null,
          errorMessage: null,
        };
      },
    });

    await expect(
      runPostInterviewAnalysisWithDependencies("interview-1", base.dependencies),
    ).resolves.toMatchObject({ status: "succeeded" });

    expect(base.calls.persistSucceededAnalysis[0]).toMatchObject({
      analysisId: "analysis-1",
      estimatedAnalysisCostUsd: 0.45,
    });
  });

  it("records failed analysis estimated cost when a model error includes usage", async () => {
    const base = createDependencies({
      async requestPostInterviewAnalysis() {
        return {
          parsed: null,
          rawResponse: { error: { message: "bad output" } },
          usage: { inputTokens: 1_000_000, outputTokens: 500_000 },
          refusal: null,
          errorMessage: "bad output",
        };
      },
    });

    await expect(
      runPostInterviewAnalysisWithDependencies("interview-1", base.dependencies),
    ).resolves.toMatchObject({ status: "failed" });

    expect(base.calls.markAnalysisRunFailed[0]).toMatchObject({
      analysisId: "analysis-1",
      errorMessage: "bad output",
      estimatedAnalysisCostUsd: 0.45,
    });
  });

  it("reruns create new analysis runs without reusing the prior analysis ID", async () => {
    const base = createDependencies();

    await runPostInterviewAnalysisWithDependencies(
      "interview-1",
      base.dependencies,
    );
    await runPostInterviewAnalysisWithDependencies(
      "interview-1",
      base.dependencies,
    );

    expect(base.calls.createPendingAnalysisRun).toHaveLength(2);
    expect(base.calls.persistSucceededAnalysis.map((call) => call.analysisId)).toEqual([
      "analysis-1",
      "analysis-2",
    ]);
  });
});
