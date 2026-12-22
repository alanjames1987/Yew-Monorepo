# Microsoft Outlook Integration

Indexes Outlook and Microsoft 365 mail through Microsoft Graph, signing in with
OAuth (`_base/oauth.ts`, `_base/microsoft.ts`). Each user registers their own
app in Microsoft Entra; its tenant ID fills `{tenant}` in the sign-in URLs.

```
start -> listMessages (one per folder, then one per page)
```

- **start** lists every folder and subfolder, skips Deleted Items, Junk Email,
  Drafts and Outbox, and removes the mail of folders no longer listed.
- **listMessages** reads a folder's `messages/delta`, 50 at a time. Items
  with `@removed` are deleted. The last page's `@odata.deltaLink` is kept in
  the sync state as `folder:<id>`, so the next sync gets only changes. A 410
  means Graph forgot it: the folder is listed again, and only messages whose
  `changeKey` changed are saved.

The id is `outlook:<folderId>:<messageId>`, so a moved message is removed from
one folder and saved in the other. The body's HTML goes through `htmlToText`.
Identities match Gmail's: the sender, and the To and Cc recipients.

## Tests

`test/test.spec.ts` runs syncs against a fake mailbox answering like Graph's
API reference: paging, delta changes, an expired delta link and a deleted
folder. Not yet tried against a real account; the manifest's `notice` says so.
