import { describe, expect, it } from "vitest";
import { verifyQuoteProposals } from "@/lib/analysis/quote-verification";
import type { CanonicalTranscriptSegment } from "@/lib/transcript/types";

const transcript: CanonicalTranscriptSegment[] = [
  {
    segmentId: "segment-1",
    interviewId: "interview-1",
    sequenceNumber: 1,
    speaker: "participant",
    text: "We need clearer tools for explaining capital tradeoffs.",
    startTimeMs: 0,
    endTimeMs: 1000,
    providerEventId: "event-1",
    isFinal: true,
  },
];

describe("Wave 5 quote verification", () => {
  it("never verifies a recap or an uncited participant line as the proposed quote", () => {
    const source: CanonicalTranscriptSegment[] = [
      { ...transcript[0], segmentId: "recap", speaker: "interviewer", text: "We tested a pilot." },
      { ...transcript[0], segmentId: "answer", sequenceNumber: 2, providerEventId: "b" },
      { ...transcript[0], segmentId: "later", sequenceNumber: 3, providerEventId: "c", text: "We tested a pilot." },
    ];
    const proposals = ["answer", "recap", "later"].map(id => ({
      quote_text: "We tested a pilot.", related_objective: null,
      reason_selected: "Trial", proposed_segment_ids: [id],
    }));
    const results = verifyQuoteProposals(proposals, source);
    expect(results.map(q => q.verification_status)).toEqual(["rejected", "rejected", "accepted"]);
    expect(results[2].source_segment_ids).toEqual(["later"]);
  });
  it("rejects inserted ellipses and added punctuation while accepting a contiguous excerpt", () => {
    const source = [{ ...transcript[0], text: "the funding of public service, particularly public safety, relies on property taxes" }];
    const proposals = [
      "the funding of public service... relies on property taxes",
      "relies on property taxes.",
      "relies on property taxes",
    ].map((quote_text) => ({
      quote_text, related_objective: "enduring_concern" as const,
      reason_selected: "Captures the funding concern.", proposed_segment_ids: ["segment-1"],
    }));
    expect(verifyQuoteProposals(proposals, source).map((quote) => quote.verification_status)).toEqual([
      "rejected", "rejected", "accepted",
    ]);
  });
  it("persists accepted source segment offsets for exact matches", () => {
    expect(
      verifyQuoteProposals(
        [
          {
            quote_text: "clearer tools",
            related_objective: "unmet_need",
            reason_selected: "Shows the desired support.",
            proposed_segment_ids: ["segment-1"],
          },
        ],
        transcript,
      ),
    ).toEqual([
      {
        quote_text: "clearer tools",
        objective: "unmet_need",
        reason_selected: "Shows the desired support.",
        verification_status: "accepted",
        source_segment_ids: ["segment-1"],
        spans: [
          {
            segment_id: "segment-1",
            start_offset: 8,
            end_offset: 21,
          },
        ],
      },
    ]);
  });

  it("retains non-matching proposals as rejected without offsets", () => {
    expect(
      verifyQuoteProposals(
        [
          {
            quote_text: "They need better capital planning software.",
            related_objective: "unmet_need",
            reason_selected: "Paraphrase should fail deterministic matching.",
            proposed_segment_ids: ["segment-1"],
          },
        ],
        transcript,
      )[0],
    ).toMatchObject({
      verification_status: "rejected",
      source_segment_ids: [],
      spans: [],
    });
  });
});
