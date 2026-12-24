# How to use interviewer recaps

**Draft for review · Wave 5 post-interview analysis**

Keep useful recaps visible to reviewers. Require participant evidence for every finding. A clear recap can point to a lost answer, but it cannot tell us whether the interviewer heard it correctly.

## Proposed decision rule

Assess each claim separately. Read the participant's words first, then compare the recap. Ask whether the participant's words still support the finding if the recap is hidden.

| Evidence available | Treatment |
| --- | --- |
| Clear participant statement | Cite the finalized participant segment. Preserve qualifications, time frame and uncertainty. |
| Participant explicitly confirms a specific idea in their own words | Cite the confirmation and any original participant evidence. Retain only the part confirmed. |
| Bare assent, a compound recap, or unclear turn order | Flag the point for review. A short “yes” alone cannot establish which details the participant accepted. |
| Garbled or missing answer followed by a coherent recap | Keep the recap as a review clue. Exclude its unsupported details from findings, coverage, tags, codes, quotes and eligibility. |
| Participant corrects a recap | Use the correction. If the contradiction remains unresolved, mark the disputed detail unclear. |

Keep all six objective rows. Use `not_covered` for an unaddressed objective, `not_discussed` for an unaddressed field and `unclear` for ambiguous evidence, as applicable. A low confidence rating cannot make an unsupported claim eligible. Only finalized participant text that passes deterministic matching can be a verified quotation.

## Worked example

Suppose a participant says “We try it with one department first.” The interviewer adds that staff feedback determines adoption. The participant then says “Yes, one department, but the director decides.”

Record a limited trial and the director's decision role. Leave the influence of staff feedback unclear. If only the interviewer recap survived, flag the possible trial for review and leave both claims out of the findings.

## Review procedure for the historical pilot

1. Compare the three recovered cases and the prior success against the same canonical segments. Check nearby turns on both sides because older transcripts sometimes place a recap before the matching answer. Never reorder stored evidence by inference.
2. For each disputed point, note the objective, segment references, speaker, discrepancy and reviewer decision in the authorized review workspace. Avoid participant identifiers and copied transcript passages. Keep review notes outside the analytical dataset.
3. Look for independent support in other participant turns. If none exists, retain uncertainty. If an authorized recording exists, use it to investigate the discrepancy without silently replacing canonical text.
4. Compare models on the same inputs. Count unsupported claims drawn from recaps, missed supported claims, incorrect uncertainty labels and rejected quotes separately. Inspect each new claim. A successful run or a valid segment ID alone cannot establish factual support.

For the pilot, the budget pressure described directly by a participant can stand independently. References to GASB complexity or small-scale trials that appear only in interviewer recaps should remain review clues. Hold broader reruns until the pilot shows these unsupported details are excluded without losing supported findings.

## Decision boundary

This draft changes no application behavior. It follows the [output specification, section 2](locked/03-per-interview-output-specification.md) and [technical specification, sections 5.2 and 6–8](locked/05-ai-voice-interviewer-mvp-technical-specification.md). Allowing an interviewer-only claim to populate a research finding or eligibility decision would require explicit approval to revise the locked requirements. No such revision is proposed here.
