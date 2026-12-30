# IMAP Email Integration

Indexes any IMAP mailbox (Fastmail, iCloud, Yahoo, Zoho, Gmail, Dovecot,
Mailcow...) with a login and an app password, through
[imapflow](https://imapflow.com) and [mailparser](https://nodemailer.com/extras/mailparser/).
It only reads: folders are opened read-only (`EXAMINE`) and messages are
fetched with `BODY.PEEK`, so nothing is even marked as read. Proton Mail only
offers IMAP through Proton Bridge and isn't supported yet.

```
start -> listFolder (one per folder) -> readMessages (50 per task)
```

- **start** lists the folders and removes the mail of folders no longer
  listed (deleted, renamed or skipped now).
- **listFolder** opens a folder, takes its `UIDVALIDITY` and every UID
  (`UID SEARCH ALL`, numbers only), and compares them with the ids saved for
  the folder: missing ones are removed, new ones are read, newest first.
- **readMessages** fetches the first 2 MB of each message, which holds its
  text (attachments come after), and parses it.

## Which Folders

The folders named in `folders`, or else every selectable folder except
Trash, Junk and Drafts, found by their RFC 6154 special-use flags rather than
their names. When the server has an All Mail folder (`\All`, as Gmail does),
the other folders are labels on the same messages, so only All Mail is read
and Gmail's Starred and Important views are skipped.

## Identity, Moves and Renames

The id is `imap:<folder>:<UIDVALIDITY>:<UID>`, with the folder URL-encoded so
one folder's prefix never starts another's. A UID only means something with
its folder's `UIDVALIDITY`, so when a server renumbers a folder, every saved
id of it goes missing and the folder is read again. Messages in IMAP never
change, so a message is read once.

A moved message is removed from one folder and saved in the other, like
Outlook's. A renamed folder is removed and read again under its new name.

A message that can't be parsed is still saved, with no text, so it isn't
fetched on every sync.

## Content

- `title`: the subject, or `(No Subject)`.
- `body`: the plain text part, or the HTML part as text, then
  `Attachments:` with the attachments' names. Attachments aren't read.
- `source`: the `webmailUrl` setting, or an IMAP URL (RFC 5092) that mail
  apps can open.
- `identities`: the sender as `sender`, To and Cc (including group members)
  as `recipient`, by email and name, like Gmail's.
- `metadata`: from, to, cc, the folder, `Message-ID`, `In-Reply-To`, the
  attachment count, and `truncated` when only the start was read.

The timestamp is the message's `Date` header, or the server's received date.

## Connection

Port 993 uses TLS; any other port (usually 143) uses STARTTLS, which is
required. Certificates must be valid. Each task opens its own connection.

## Tests

`test/test.spec.ts` runs syncs against a fake server (`src/session.ts` is
mocked). The sync was also run against a real Dovecot 2.4.5: special-use
folders, a `\Noselect` parent folder, an encoded subject, an HTML-only
message, a 3.4 MB message, and new, deleted and moved messages and a renamed
folder between syncs.
