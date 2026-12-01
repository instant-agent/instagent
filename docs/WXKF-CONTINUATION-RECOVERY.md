# WeChat continuation lifecycle

Per the user's 2026-11-28 decision, no operator reconciliation or recovery API is needed.

- Persist the queue before sending; remove an entry only after acknowledgement. Explicitly rejected entries remain ready for a later continuation.
- A result-unknown entry keeps `deliveryState: sending` and its `sendingAt` timestamp. Skip it and continue with later ready messages. Never automatically replay an unknown result.
- More than ten minutes after `sendingAt`, its effective state is `abnormal`. Evaluate and persist aging when the queue is next read for continuation or append; this is not a timer that writes at exactly ten minutes. Old records without `sendingAt` use their original `at` timestamp.
- Both `sending` and `abnormal` expire three days after the entry's original queue timestamp. They do not require manual intervention. Reads, new messages and retries do not extend an older entry's lifetime. Entries without a legacy timestamp acquire one at their first read.
- KV expiration clears an idle queue. A queue containing newer entries lives until the newest entry expires, while per-entry checks discard older expired entries on read. KV's minimum 60-second expiration can delay physical key deletion near a deadline; expired entries are never resent.
- Ordinary pending messages retain the existing twenty-entry trimming behavior; unresolved entries are not prematurely trimmed, but still expire normally.

This policy accepts that a result-unknown message may never be delivered. It avoids duplicating a possibly delivered message and never blocks subsequent messages. No automatic receipt lookup, administrative confirmation, or indefinite retention is introduced.

Run `node --test tests/deployment/wxkf-continue.test.mjs` for explicit failure/retry, unknown-result isolation, ten-minute and three-day boundaries, quota rollover and forced-exit recovery. The restart test launches a real Node subprocess with file-backed storage and a fake channel. Production KV consistency, cross-executor concurrent writes, and withdrawal/mute/business-expiry checks remain outside this change.
