# Trello Integration

Indexes the cards on Trello boards: title, board and list, labels, due date,
description, checklists, comments and attachment names. One card is one
result, and clicking it opens the card in Trello.

## Task Flow

```
start -> syncBoard (one per board that changed)
```

- **start** lists the open boards the token can see (`/members/me/boards`),
  keeps the ones named in the Boards field (all of them when it's empty), and
  queues a `syncBoard` for each board whose `dateLastActivity` differs from
  the one saved in `sync_state` under `board:<boardId>`. Every board is read
  at least once a day regardless. It also removes the cards of boards that
  are no longer indexed.
- **syncBoard** reads the board in three calls: its lists, its open cards
  (with checklists, members and attachments), and its comments
  (`/boards/{id}/actions?filter=commentCard`, paged at 1000). Trello refuses
  comments inline for a whole board. Paging stops after `MAX_COMMENT_PAGES`
  (20) pages, newest first, so on a board with more than 20,000 comments the
  oldest ones aren't indexed. Only cards whose text changed are
  emitted; known cards Trello no longer shows (archived or deleted) are
  emitted as deletes.

## Identity

The external id is `trello:<boardId>:<cardId>`. A card moved to another board
is removed from the old board and added under the new one. The timestamp is
when the card was created, read from its id.

## Authentication

An API key and a user token, sent as
`Authorization: OAuth oauth_consumer_key="<key>", oauth_token="<token>"` so
they never appear in URLs or logs. A 401 marks the integration for reauth;
a 429 is retried after Trello's `Retry-After`.

Trello allows 100 requests per 10 seconds per token, so a sync costs one call
plus three per changed board.
