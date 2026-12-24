import {
  ANALYSIS_PROMPT_VERSION, ELIGIBILITY_PROMPT_VERSION, ELIGIBILITY_SCHEMA_VERSION,
  OUTPUT_SPECIFICATION_VERSION, STRUCTURED_SCHEMA_VERSION,
} from "@/lib/analysis/constants";
import type { AnalysisRepository } from "@/lib/analysis/repository";
import {
  runPostInterviewAnalysisWithDependencies,
  type PostInterviewAnalysisRunnerDependencies,
} from "@/lib/analysis/runner";
import type { AnalysisUsage } from "@/lib/analysis/types";
import { estimateModelCostUsd, roundCostUsd } from "@/lib/cost-estimation";

export const models = ["gpt-4o-mini", "gpt-5.4-mini-2026-03-17"] as const;
type Dependencies = PostInterviewAnalysisRunnerDependencies;
type Reader = Pick<AnalysisRepository, "loadInterviewForAnalysis" | "loadCanonicalTranscriptSegments">;
type Requests = Pick<Dependencies, "requestEligibilityClassification" | "requestPostInterviewAnalysis">;

export async function compareInterview(id: string, reader: Reader, requestsFor: (model: string) => Requests) {
  const interview = await reader.loadInterviewForAnalysis(id);
  if (!interview || interview.transcriptStatus !== "stable") {
    throw new Error("Pilot requires a stable interview.");
  }
  const segments = await reader.loadCanonicalTranscriptSegments(id);
  const runs = [];
  for (const model of models) {
    const requests = requestsFor(model);
    const usage: AnalysisUsage[] = [];
    const capture = (request: Requests["requestEligibilityClassification"]) =>
      async (input: Parameters<typeof request>[0]) => {
        if (input.participantClaims) review.participantClaims = input.participantClaims;
        const response = await request(input);
        usage.push(response.usage);
        return response;
      };
    const review: Record<string, unknown> = {};
    // Never give the runner a database writer, even when eligibility fails.
    const result = await runPostInterviewAnalysisWithDependencies(id, {
      analysisModel: model,
      requestEligibilityClassification: capture(requests.requestEligibilityClassification),
      requestPostInterviewAnalysis: capture(requests.requestPostInterviewAnalysis),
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
    analysisPrompt: ANALYSIS_PROMPT_VERSION, eligibilityPrompt: ELIGIBILITY_PROMPT_VERSION,
    analysisSchema: STRUCTURED_SCHEMA_VERSION, eligibilitySchema: ELIGIBILITY_SCHEMA_VERSION,
    specification: OUTPUT_SPECIFICATION_VERSION, runs,
  };
}
