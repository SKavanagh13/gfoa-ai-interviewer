# Wave 4 transcript ordering

Participant transcription can finish after the interviewer responds. The sideband worker now reserves positions at audio commitment or conversation item creation. Finalized text is written immediately at the reserved position. A temporary gap during capture is expected. A confirmed transcription failure, unmatched participant completion, inconsistent predecessor, or outstanding reservation at normal close blocks automatic analysis.

## Historical records

The older capture path persisted the completion event ID and assigned a sequence on insertion. It did not store the conversation item ID or predecessor. The parser did not populate the optional audio timestamps. Completion event IDs support deduplication but do not encode conversation order.

Preserve existing segments and analysis versions. Consecutive turns from one speaker can be legitimate. A matching recap can flag a possible reversal for review, but cannot establish chronology by itself. A reliable reconstruction would require independent evidence such as an authorized original recording or retained provider events with item links. This change does not backfill historical records.

## Before rollout

1. Use a test interview with an opening, two consecutive answers, a pause, a timing update and a normal close. Compare the spoken order against the numbered admin transcript. Confirm the timing update has no transcript position.
2. Verify that a delayed participant completion fills its earlier position, each segment occurs once and the stable transcript has contiguous numbers. Check that exactly one analysis is queued.
3. In a controlled event replay, omit the last committed transcript and verify processing fails with no analysis queued. Check the failure message in admin.
4. Check reconnects and worker interruptions separately. Reservations live in the sideband process. After process loss the stale-session finalizer can detect stored gaps but cannot detect an unpersisted trailing reservation. Concurrent writers for the same interview are not coordinated by this change.

Provider reference: [Realtime server events](https://developers.openai.com/api/reference/resources/realtime/server-events).
