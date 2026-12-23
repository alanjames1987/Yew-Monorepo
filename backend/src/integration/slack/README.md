# Slack Integration

Indexes the messages in the channels the user is in. A message with its replies
is one result, and clicking it opens the message. Marked `"edition":
"enterprise"`.

Tasks, identity (`slack:<channelId>:<threadTs>`) and removed channels are
`ChatIntegration`'s job (`_base/chat.ts`). `src/main.ts` only reads.

## Authentication

A user token (`xoxp-`) from an app the user creates in their own workspace,
with the manifest in the docs. Internal apps keep Slack's Tier 3 limits and 999
messages a page; apps distributed outside the Marketplace got 1 request a
minute and 15 messages from May 2025. Slack answers errors with HTTP 200 and
`ok: false`; login errors become a 401, so the poller asks to sign in again.

## Reading

Slack can't list changes, only messages by time. So:

- `conversations.history` lists root messages, newest first, from 30 days ago,
  or from the beginning on the first sync and once a week.
- A root's `reply_count`, `latest_reply`, `edited` and `subtype` are its
  version. Changed messages without replies are saved from the history page;
  threads are read with `conversations.replies` in `readThreads` tasks.
- A saved thread whose time falls within a page, but isn't on it, was deleted.
- An edited reply doesn't change the root, so it waits for a full read with
  `forceRefetch`, or for another change to its thread.

A 429 waits for `Retry-After` up to a minute, five times, inside the task.
People are read with `users.info` and kept for an hour across tasks.

## Tests

`test/test.spec.ts` runs syncs against a fake workspace that answers like
Slack's API reference. Also tested against a real workspace on Dec 23,
2026: threads, edits, deletes and search.
