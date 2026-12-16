# Gmail Integration

Indexes a Gmail mailbox through the Gmail API (`googleapis`). One message is
one result, and clicking it opens the message in Gmail.

## Task Flow

```
start -> getEmailList (full sync)   -> downloadEmail (one per new message)
                                    -> getEmailList (next page)
      -> checkChanges (incremental) -> downloadEmail (one per changed message)
                                    -> checkChanges (next page)
```

- **start** runs `checkChanges` inline when `sync_state` holds a
  `historyId`, and `getEmailList` otherwise (first sync, an expired history
  id, or a force re-sync).
- **getEmailList** lists one page of 50 message ids (`users.messages.list`,
  which leaves out Spam and Trash), queues a `downloadEmail` for each id
  `contentExists` doesn't know, and queues the next page. After 3 pages in a
  row with nothing new it stops early, so a later full sync doesn't walk the
  whole mailbox.
- **checkChanges** reads `users.history.list` from the stored `historyId`
  (`messageAdded`, `messageDeleted`, `labelAdded`, `labelRemoved`, 100 per
  page), emits deletes, queues a `downloadEmail` for every other message it
  touched, and queues the next page.
- **downloadEmail** fetches the message (`format: 'full'`) and emits it.

## Sync State

`sync_state` holds `{ historyId }`:

- A full sync saves the account's current `historyId` (from
  `users.getProfile`) when it reaches its last page or stops early, never
  while another page is still queued.
- The last `checkChanges` page saves the `historyId` Gmail returns.
- Gmail expires history ids after about a week and answers 404. The task
  then saves `{ historyId: null }` and queues a full `getEmailList`.

Because the state is applied only after the output is saved, a crash
re-fetches rather than skips.

## Identity

The external id is the Gmail message id. The timestamp is the message's
`internalDate`.

## Content

- `title`: the subject, or `(No Subject)`.
- `body`: the message body with HTML tags and common entities stripped,
  first 50,000 characters.
- `source`: `https://mail.google.com/mail/u/0/#inbox/<id>`.
- `identities`: From as `sender`, To and Cc as `recipient`, each address
  lowercased plus a second entry for the display name when there is one.
- `metadata`: `from`, `to`, `cc`, `threadId`, `labelIds`, `hasAttachments`,
  `attachmentCount`.

`toSearchableText` adds From, To and Cc to title and body. Attachments
aren't downloaded.

## Updates and Deletes

In `checkChanges`, a `messageDeleted` record or a `TRASH`/`SPAM` label added
emits `deleted: true`. Any other label change or new message is downloaded
again and reconciled, so a label change updates the row. If a message is
both deleted and changed in one page, the delete wins.

A `downloadEmail` that fails (other than a 401) emits a `code: 500` output
titled `Error` with the body `Failed to download email`. It has the
message's id, so it's saved, and a later successful download replaces it.

A force re-sync ignores `historyId` and makes `getEmailList` treat every
message as new, so the whole mailbox is downloaded and reconciled again.

## Authentication

OAuth 2.0 (`authType: "oauth"`). Each user brings their own Google OAuth
client: `configFlow` asks for `clientId` and `clientSecret`, which are saved
in that user's `integration_config` and reach the integration as
`__integrationConfig`. There's no environment fallback; without them,
`generateAuthorizationUrl()` and `exchangeCodeForTokens()` throw. Rows from
before this change may still hold the client in `credentials`, which is
used as a fallback.

The OAuth flow (`/v1/user-integration/oauth/gmail/authorize` and
`/callback`) asks for `gmail.readonly` and `gmail.labels` with
`access_type: 'offline'` and `prompt: 'consent'`, and
`validateTokens()` requires both an access and a refresh token. See
`docs/developer-docs/integration/oauth.md`.

On a 401 or `invalid_grant`, each handler refreshes once through
`credentialService.getOAuthCredentials()` (the backend holds the refresh
lock) and retries. If that fails, the poller marks the integration for
reauth.

Other API errors in `getEmailList` and `checkChanges` are logged and the
task ends with what it has; the next poll tries again.

## Tests

- `test/history-sync.ts` (run by `history-sync.spec.ts`) covers full and
  incremental sync with `googleapis` mocked.
- `test/to-content.spec.ts` covers content mapping and identities.
- `test/test.ts` calls the real Gmail API with tokens from `.env` (see
  `.env.example`). It isn't a `*.spec.ts`, so the backend suite doesn't run
  it.
- `backend/test/v1/user-integration-content/gmail-reconciliation.e2e-spec.ts`
  runs reconciliation against a real database.
