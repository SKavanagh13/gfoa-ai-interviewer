import { validateTranscriptForCanonicalUse } from "@/lib/transcript/canonical";
import type { CanonicalTranscriptSegment } from "@/lib/transcript/types";
import {
  countParticipantWords,
  validateEligibilityModelResult,
} from "@/lib/analysis/output-validation";
import type { EligibilityModelResult } from "@/lib/analysis/types";

export type DeterministicEligibilityResult =
  | { status: "invalid_transcript"; errorMessage: string }
  | { status: "word_count_failed"; participantWordCount: number }
  | { status: "classifier_required"; participantWordCount: number };

export type EligibilityDecision =
  | {
      eligible: true;
      damagedSegmentIds: string[];
      participantClaims: EligibilityModelResult["participant_claims"];
      participantWordCount: number;
      supportingObjective: NonNullable<EligibilityModelResult["supporting_objective"]>;
      supportingSegmentIds: string[];
      rationale: string;
    }
  | {
      eligible: false;
      participantWordCount: number;
      supportingObjective: null;
      supportingSegmentIds: string[];
      rationale: string;
    };

export function evaluateDeterministicEligibility(
  segments: readonly CanonicalTranscriptSegment[],
): DeterministicEligibilityResult {
  const validation = validateTranscriptForCanonicalUse(segments);

  if (!validation.ok) {
    return { status: "invalid_transcript", errorMessage: validation.errorMessage };
  }

  const participantWordCount = countParticipantWords(validation.orderedSegments);

  if (participantWordCount < 40) {
    return { status: "word_count_failed", participantWordCount };
  }

  return { status: "classifier_required", participantWordCount };
}

export function decideEligibilityFromClassifier(
  classifierOutput: unknown,
  segments: readonly CanonicalTranscriptSegment[],
  participantWordCount: number,
): EligibilityDecision | { errorMessage: string } {
  const validation = validateEligibilityModelResult(classifierOutput, segments);

  if (!validation.ok) return { errorMessage: validation.errorMessage };

  if (
    !validation.result.eligible ||
    !validation.result.supporting_objective
  ) {
    return {
      eligible: false,
      participantWordCount,
      supportingObjective: null,
      supportingSegmentIds: [],
      rationale: validation.result.rationale,
    };
  }

  return {
    eligible: true,
    damagedSegmentIds: validation.result.damaged_segment_ids,
    participantClaims: validation.result.participant_claims,
    participantWordCount,
    supportingObjective: validation.result.supporting_objective,
    supportingSegmentIds: validation.result.supporting_segment_ids,
    rationale: validation.result.rationale,
  };
}
