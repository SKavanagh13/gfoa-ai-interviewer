# Automatic evidence weighting

Wave 5 keeps directly supported findings at normal weight. A credible recap clarifying an incomplete answer is saved separately at moderate weight when participant words support part of the point, or low weight when only the recap is intelligible. Neither changes direct coding or eligibility. Contradictions favor the participant. Vague or speculative material stays unclear. No manual approval is required.

For example, a recap about testing in one department after a garbled answer can support a low-weight indication of a limited trial. It cannot supply a participant quotation. If the participant directly denies a trial, exclude the recap interpretation.

## Expanded pilot

Passing thirteen distinct eligible candidate IDs selects GPT-5.4 mini only, with up to three cases in parallel and 39 API requests. Recovery sees the direct findings to avoid repetition. A second check suppresses matching text or substantial keyword overlap. This can miss paraphrases or omit closely related details.

## Four-case model comparison

Run the command below in a separate process with the existing analysis worker environment loaded, including its Supabase and OpenAI settings. The script reads each stable transcript once and uses the same input for both models. It calls the paid API up to 24 times, including eligibility checks. Pass only one UUID for an isolated retry of up to six calls. It never queues work or writes to Supabase. Do not change the production model setting.

```sh
node node_modules/tsx/dist/cli.mjs scripts/run-analysis-pilot.ts <garbled-id> <eligibility-id> <tags-id> <control-id>
```

Use full interview UUIDs in the order below. Review the numbered JSON files in the new folder under the running user's home directory. They contain sensitive research output and evidence references. Keep them in approved private storage outside source control. The files include model names, prompt versions, token counts, estimated costs and quote decisions. Missing usage yields a null estimate. Standard text pricing excludes caching discounts. See [GPT-5.4 mini pricing](https://developers.openai.com/api/docs/models/gpt-5.4-mini).

| Case | Preserve | Watch for |
| --- | --- | --- |
| Garbled transcript | Economic pressure on budgeting and maintaining quality in turn 12 | Unqualified claims about standards, revenue reliability, small trials or staff input. Require explicit limitations. |
| Earlier eligibility error | GASB 103 and grant reporting in turn 2, hiring difficulties in turns 4 and 6 | Losing legitimate evidence after tightening the rules. Reject paraphrases presented as quotes. |
| Earlier tag failure | Purchasing controls and flexibility in turns 2–6 | Unsupported tags or generalizations beyond the described constraints. |
| Prior success | Staffing challenges and changes to financial reporting | Describing the reporting system switch as an ERP replacement despite the participant's distinction in turn 8. |

Compare the two new runs with each other to assess the model effect. Compare each model with its own previous v9 run on the same four interviews to assess the combined prompt and validation changes. Record any failure or ineligible decision before comparing successful outputs. Require all six objectives per success. Check each cited claim against participant words, including retained caveats. Do not select a model by quote count alone. A four-case pilot can expose regressions but cannot estimate a population-wide accuracy rate.

## Decision boundary

This guidance follows the [output specification, section 2](locked/03-per-interview-output-specification.md) and [technical specification, sections 5.2 and 6–8](locked/05-ai-voice-interviewer-mvp-technical-specification.md). Eligibility v7 extracts specific claims from finalized participant turns without interviewer recaps. Only turns independently identified as damaged qualify for recap recovery. The split pilot uses independent direct and recovery requests. Direct analysis sees participant turns only. Recovery receives the canonical transcript only for interviews with flagged damage. Moderate weight also requires an exact participant fragment sharing at least two substantive English terms with both the finding and the interviewer statement. This conservative heuristic can miss paraphrases and cannot verify meaning. Production analysis v12 uses the same split as the pilot and stores qualified findings with both source references. The pilot checks for direct findings contaminated by indirect details, lost evidence, inaccurate quotes and incorrect weighting.
