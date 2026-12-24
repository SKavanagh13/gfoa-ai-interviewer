# Participant transcription pilot

Compare the production baseline at `0d30c49` with `transcriptionContextV1` in an isolated test environment. The candidate assumes English interviews. Keep the same transcription model, voice activity detection, interviewer and microphone configuration. Use the same authorized test audio for both versions. Keep test sessions out of research results.

First confirm that the Realtime call accepts the session configuration and that the server saves finalized participant segments. Check the [turn ordering cases](transcript-order-validation.md) in both versions.

| Spoken test material | Check |
| --- | --- |
| “We’re implementing GASB 103 and preparing the ACFR.” | Preserve both acronyms and the number. |
| “GFOA guidance helped with fund accounting in our ERP.” | Check each term without expanding it. |
| “We didn’t change our policy. We only talked about it.” | Preserve the negative and avoid inserting glossary terms. |
| “No.” followed by silence, then “I’m not sure.” | Check short answers, language shifts and invented speech. |
| “The deadline was in May, sorry, March.” | Keep the correction and both months. |

Repeat with different speakers and ordinary office noise. Compare the stored participant text against what was actually spoken. Count missing turns, incorrect terms, language shifts, added words and meaning changes for each version. Record the number of turns tested. Check both ordinary and technical vocabulary before choosing a configuration. Investigate any invented terms or changed meaning before rollout.

If the interview population includes other languages, evaluate those separately before using an English hint. Existing transcript text cannot establish acoustic accuracy without a reference recording.
