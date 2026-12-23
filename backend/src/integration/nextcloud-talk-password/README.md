# Nextcloud Talk - Password Integration

Indexes Nextcloud Talk chat messages. One message is one result, and clicking
it opens the message in Talk. The user signs in with a Nextcloud app password;
a Login Flow v2 version (Trello AALkMUM5) will be a separate integration, and
since every sync backfills from the start of each conversation, switching
loses nothing.

## Task Flow

```
start -> syncRoom (one per conversation) -> syncRoom (while more to read)
```

- **start** lists the conversations (`/ocs/v2.php/apps/spreed/api/v4/room`),
  skips the Talk changelog, keeps the ones named in the Conversations field
  (all of them when it's empty), and queues a `syncRoom` for each one. A quiet
  conversation costs one request that Talk answers with 304. It can't skip
  quiet-looking ones: an edit or delete is a hidden system message that
  changes neither `lastActivity` nor the last message id (Trello lwajTcxC).
  It also removes the messages of conversations that are no longer indexed.
- **syncRoom** reads messages after the saved id, oldest first
  (`/api/v1/chat/<token>?lookIntoFuture=1&timeout=0`), following
  `X-Chat-Last-Given` until Talk answers 304. The first sync starts at 0, so
  it backfills the whole history. After 10 pages of 200 it saves what it has
  and queues a follow-up `syncRoom`; `start` leaves the conversation alone for
  15 minutes meanwhile, then resumes it from the saved id if the chain stalled.

Talk reports changes as new system messages, so reading forward catches them:

- `message_edited` carries the edited message as `parent`; it is re-saved,
  keeping the reply context saved before (edit notices don't include it).
- `message_deleted` names the deleted message as `parent`; it is removed.
- `history_cleared` removes every saved message before it.

Indexed message types are `comment` (including file shares and captions),
`object_shared` (polls, locations) and `private_reply`. System messages,
commands, reactions, voice messages, recordings and expiring messages are not.

## Identity

The external id is `nextcloud-talk:<token>:<messageId>`. The timestamp is when
the message was sent.

## Authentication

Basic auth with the username and app password, plus `OCS-APIRequest: true`.
`validateAuthentication` calls `/ocs/v2.php/cloud/user` and the room list, so
a wrong address, password, or a server without Talk fails on save. A 401 marks
the integration for reauth; 429 and 503 retry after `Retry-After`. A
conversation that answers 403, 404 or 412 (left, deleted, or behind a lobby)
is skipped without failing the task.

Every chat request passes `setReadMarker=0`, `markNotificationsAsRead=0` and
`noStatusUpdate=1`, so syncing never moves the user's read marker, clears
their notifications, or shows them online.
