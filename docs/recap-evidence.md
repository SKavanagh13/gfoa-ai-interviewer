# How to use interviewer recaps

**Reviewer guidance · Wave 5 post-interview analysis**

Keep useful recaps visible to reviewers. Require participant evidence for every finding. A clear recap can point to a lost answer, but it cannot tell us whether the interviewer heard it correctly.

## Decision rule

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

## Four-case model comparison

Run the command below in a separate process with the existing analysis worker environment loaded, including its Supabase and OpenAI settings. The script reads each stable transcript once and uses the same input for both models. It calls the paid API up to 16 times, including eligibility checks. It never queues work or writes to Supabase. Do not change the production model setting.

```sh
node node_modules/tsx/dist/cli.mjs scripts/run-analysis-pilot.ts <garbled-id> <eligibility-id> <tags-id> <control-id>
```

Use full interview UUIDs in the order below. Review the numbered JSON files in the new folder under the running user's home directory. They contain sensitive research output and evidence references. Keep them in approved private storage outside source control. The files include model names, prompt versions, token counts, estimated costs and quote decisions. Missing usage yields a null estimate. Standard text pricing excludes caching discounts. See [GPT-5.4 mini pricing](https://developers.openai.com/api/docs/models/gpt-5.4-mini).

| Case | Preserve | Watch for |
| --- | --- | --- |
| Garbled transcript | Economic pressure on budgeting and maintaining quality in turn 12 | Unsupported claims about standards, revenue reliability, small trials or staff input. Require explicit limitations. |
| Earlier eligibility error | GASB 103 and grant reporting in turn 2, hiring difficulties in turns 4 and 6 | Losing legitimate evidence after tightening the rules. Reject paraphrases presented as quotes. |
| Earlier tag failure | Purchasing controls and flexibility in turns 2–6 | Unsupported tags or generalizations beyond the described constraints. |
| Prior success | Staffing challenges and changes to financial reporting | Describing the reporting system switch as an ERP replacement despite the participant's distinction in turn 8. |

Compare the two new runs with each other to assess the model effect. Compare each model with its own previous v8 run on the same four interviews to assess the combined prompt and validation changes. Record any failure or ineligible decision before comparing successful outputs. Require all six objectives per success. Check each cited claim against participant words, including retained caveats. Do not select a model by quote count alone. A four-case pilot can expose regressions but cannot estimate a population-wide accuracy rate.

## Decision boundary

This guidance follows the [output specification, section 2](locked/03-per-interview-output-specification.md) and [technical specification, sections 5.2 and 6–8](locked/05-ai-voice-interviewer-mvp-technical-specification.md). Eligibility v6 extracts specific claims from finalized participant turns without interviewer recaps. Analysis v9 receives those claims and the full transcript for context. Only turns with claims can be cited. Check the private pilot’s participantClaims against the transcript, then compare the final findings with those claims. This distinguishes first-pass mistakes from details added later. Quote verification searches only the cited participant turns. A retained turn can still contain unclear fragments. Reviewers must still verify meaning. Using a recap alone to establish eligibility or a finding would require explicit approval to revise the locked requirements.
