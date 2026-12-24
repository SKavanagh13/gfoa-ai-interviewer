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
  damagedIds: readonly string[],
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
    if (!damagedIds.includes(answer.segmentId)) continue;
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

// A missing direct citation must never turn a supplemental finding into a code.
// Preserve the original provider response separately for analysis history.
export function gateDirectEvidence(value: unknown): unknown {
  if (!value || typeof value !== "object" || !("objective_results" in value)
      || !Array.isArray(value.objective_results)) return value;
  return {
    ...value,
    objective_results: value.objective_results.map(row => {
      if (!row || !Array.isArray(row.supporting_segment_ids)
          || !Array.isArray(row.structured_fields)) return row;
      const absent = row.coverage === "not_covered";
      const unclear = row.coverage === "unclear";
      const missing = row.supporting_segment_ids.length === 0 &&
        ["partially_covered", "sufficiently_covered"].includes(row.coverage);
      if (!absent && !unclear && !missing) return row;
      return {
        ...row,
        coverage: absent ? "not_covered" : "unclear",
        confidence: "low",
        narrative_summary: absent ? "Not sufficiently discussed." : "Unclear from the participant's answer.",
        structured_fields: row.structured_fields.map((field: StructuredField) =>
          field?.value_status === "supported"
            ? { ...field, value_status: absent ? "not_discussed" : "unclear", value: null }
            : field),
      };
    }),
  };
}
