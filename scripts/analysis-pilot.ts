import {
  ELIGIBILITY_PROMPT_VERSION, ELIGIBILITY_SCHEMA_VERSION,
  OUTPUT_SPECIFICATION_VERSION,
} from "@/lib/analysis/constants";
import { directVersion, recoveryVersion, qualifyRecaps } from "./split-analysis";
import type { AnalysisRepository } from "@/lib/analysis/repository";
import {
  runPostInterviewAnalysisWithDependencies,
  type PostInterviewAnalysisRunnerDependencies,
} from "@/lib/analysis/runner";
import type { AnalysisUsage } from "@/lib/analysis/types";
import { estimateModelCostUsd, roundCostUsd } from "@/lib/cost-estimation";

export function validPilotIds(ids: string[]) {
  return (ids.length === 1 || ids.length === 4 || ids.length === 13) &&
    new Set(ids.map(id => id.toLowerCase())).size === ids.length &&
    ids.every(id => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id));
}

export const models = ["gpt-4o-mini", "gpt-5.4-mini-2026-03-17"] as const;
type Dependencies = PostInterviewAnalysisRunnerDependencies;
type Reader = Pick<AnalysisRepository, "loadInterviewForAnalysis" | "loadCanonicalTranscriptSegments">;
type Requests = Pick<Dependencies, "requestEligibilityClassification" | "requestPostInterviewAnalysis"> & { requestRecovery: Dependencies["requestPostInterviewAnalysis"] };

export async function compareInterview(id: string, reader: Reader, requestsFor: (model: string) => Requests, selected: readonly (typeof models)[number][] = models) {
  const interview = await reader.loadInterviewForAnalysis(id);
  if (!interview || interview.transcriptStatus !== "stable") {
    throw new Error("Pilot requires a stable interview.");
  }
  const segments = await reader.loadCanonicalTranscriptSegments(id);
  const runs = [];
  for (const model of selected) {
    const requests = requestsFor(model);
    const usage: AnalysisUsage[] = [];
    const capture = (request: Requests["requestEligibilityClassification"]) =>
      async (input: Parameters<typeof request>[0]) => {
        if (input.participantClaims) {
          review.participantClaims = input.participantClaims;
          review.damagedTurns = input.turns?.participant;
        }
        const response = await request(input).catch(() => ({
          parsed: null, rawResponse: null, errorMessage: "Pilot request failed before a readable response.",
          refusal: null, usage: { inputTokens: null, outputTokens: null },
        }));
        usage.push(response.usage);
        return response;
      };
    const review: Record<string, unknown> = {};
    // Never give the runner a database writer, even when eligibility fails.
    const result = await runPostInterviewAnalysisWithDependencies(id, {
      analysisModel: model,
      requestEligibilityClassification: capture(requests.requestEligibilityClassification),
      async requestPostInterviewAnalysis(input) {
        const direct = await capture(requests.requestPostInterviewAnalysis)({
          ...input,
          serializedTranscript: segments.filter(s => s.isFinal && s.speaker === "participant")
            .map(s => "[" + String(s.sequenceNumber).padStart(4, "0") + "] participant: " + s.text).join("\n"),
          turns: { participant: input.turns?.participant ?? [], interviewer: [] },
        });
        if (direct.errorMessage || !direct.parsed || typeof direct.parsed !== "object") return direct;
        let findings: unknown[] = [];
        review.recovery = "not_needed";
        if (input.turns?.participant.length && input.turns.interviewer.length) {
          const rows = "objective_results" in direct.parsed ? direct.parsed.objective_results : [];
          const existingFindings = Array.isArray(rows) ? rows.flatMap(row =>
            typeof row?.narrative_summary === "string" && row?.supporting_segment_ids?.length
              ? [row.narrative_summary] : []) : [];
          existingFindings.push(...(input.participantClaims ?? []).map(claim => claim.statement));
          const recovery = await capture(requests.requestRecovery)({
            ...input, existingFindings, participantClaims: undefined, segmentMap: "", participantContext: {},
          });
          review.recovery = recovery.errorMessage ?? "completed";
          if (!recovery.errorMessage) findings = qualifyRecaps(recovery.parsed, segments, existingFindings);
        }
        return { ...direct, parsed: { ...direct.parsed, recap_findings: findings } };
      },
      repository: {
        async loadInterviewForAnalysis() { return interview; },
        async loadCanonicalTranscriptSegments() { return segments; },
        async recordEligibility({ eligibility, supportingObjective, supportingSegmentIds }) {
          review.eligibility = { eligibility, supportingObjective, supportingSegmentIds };
        },
        async createPendingAnalysisRun() { return "local-pilot"; },
        async loadPendingAnalysisRun() { return null; },
        async loadPendingAnalysisRuns() { return []; },
        async loadPendingAnalysisRunForInterview() { return null; },
        async markAnalysisRunFailed() {},
        async persistSucceededAnalysis({ output, verifiedQuotes }) {
          review.output = { ...output, representative_quotes: verifiedQuotes };
        },
      },
    });
    const costs = usage.map(tokens => estimateModelCostUsd({ model, ...tokens }));
    const estimatedUsd = costs.length && costs.every(cost => cost !== null)
      ? roundCostUsd(costs.reduce((sum, cost) => sum + cost, 0)) : null;
    runs.push({
      estimatedUsd,
      model, usage, status: result.status, review,
      error: result.status === "failed" ? result.errorMessage : undefined,
    });
  }
  return {
    analysisPrompt: directVersion, recoveryPrompt: recoveryVersion, eligibilityPrompt: ELIGIBILITY_PROMPT_VERSION,
    analysisSchema: directVersion, eligibilitySchema: ELIGIBILITY_SCHEMA_VERSION,
    specification: OUTPUT_SPECIFICATION_VERSION, runs,
  };
}
