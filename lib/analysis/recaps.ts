import { OBJECTIVES, type Objective } from "@/lib/analysis/constants";
import type { CanonicalTranscriptSegment } from "@/lib/transcript/types";
import type { StructuredField } from "@/lib/analysis/types";

export type RecapFinding = {
  objective: Objective;
  statement: string;
  source: "partial_with_recap" | "recap_only";
  weight: "moderate" | "low";
  participant_segment_id: string;
  interviewer_segment_id: string;
};

export function resolveRecaps(
  proposals: unknown,
  segments: readonly CanonicalTranscriptSegment[],
  usableIds: readonly string[],
): RecapFinding[] {
  if (!Array.isArray(proposals)) return [];
  const turns = new Map(segments.filter(s => s.isFinal && s.text.trim())
    .map(s => [s.sequenceNumber, s]));
  const findings: RecapFinding[] = [];
  for (const proposal of proposals) {
    if (!proposal || !OBJECTIVES.includes(proposal.objective)
        || typeof proposal.statement !== "string" || !proposal.statement.trim()
        || !["partial_with_recap", "recap_only"].includes(proposal.source)) continue;
    const answer = turns.get(proposal.participant_turn);
    const recap = turns.get(proposal.interviewer_turn);
    if (answer?.speaker !== "participant" || recap?.speaker !== "interviewer") continue;
    const partial = proposal.source === "partial_with_recap" && usableIds.includes(answer.segmentId);
    findings.push({
      objective: proposal.objective,
      statement: proposal.statement.trim(),
      source: partial ? "partial_with_recap" : "recap_only",
      weight: partial ? "moderate" : "low",
      participant_segment_id: answer.segmentId,
      interviewer_segment_id: recap.segmentId,
    });
  }
  return findings;
}

// Append only after validating the locked direct fields. Older runs remain arrays.
export function fieldsWithRecaps(fields: StructuredField[], objective: Objective, findings: RecapFinding[]) {
  return [...fields, ...findings.filter(f => f.objective === objective).map(f => ({
    field_name: "interviewer_recap",
    value: f.statement,
    value_status: f.source + "_" + f.weight + "_weight",
    evidence_source: f.source,
    evidence_weight: f.weight,
    participant_segment_id: f.participant_segment_id,
    interviewer_segment_id: f.interviewer_segment_id,
  }))];
}
