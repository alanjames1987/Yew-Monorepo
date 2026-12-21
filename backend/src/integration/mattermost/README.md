# Mattermost Integration

Indexes the messages in the channels the user is in. A message with its replies
is one result, and clicking it opens the message.

Tasks, identity (`mattermost:<channelId>:<rootPostId>`) and removed channels
are `ChatIntegration`'s job (`_base/chat.ts`). `src/main.ts` only reads.

## Reading

- The first sync, a forced one, and any sync after which more than 1,000 posts
  changed read the whole channel: root posts, 200 a page, with
  `collapsedThreads=true`, so each says how many replies it has. A thread is
  read with `/posts/<id>/thread` when it's new or its `update_at` changed.
- Other syncs ask for `/channels/<id>/posts?since=<time>`. That returns every
  post added, edited or deleted since then, replies included, up to 1,000. A
  root's `update_at` changes with its replies, so it's the thread's version.
- An edit leaves a deleted copy of the old text, with `original_id` set. It
  stands for the edited post, not a deletion.

System posts ("ada joined the channel") are left out. Webhook posts are named
after their `override_username`.

## Tests

`test/test.spec.ts` covers reading the answers. The integration was also run
against Mattermost 12.2: threads, edits and deletions of messages and replies,
direct messages, choosing channels, and 1,050 posts added at once.
