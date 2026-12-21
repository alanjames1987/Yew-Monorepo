# Network Share (SMB) Integration

Indexes the documents and text files on one SMB share: a NAS, a Windows shared
folder or a Samba server. One file is one result.

Everything about walking directories, refreshing, deleting and reading text is
`FileServerIntegration` (`_base/file-server.ts`), shared with FTP and
described in the [FTP README](../ftp/README.md). This folder only lists
directories and downloads files.

## The Client

`src/smb-client.ts` runs Samba's `smbclient`. It supports signing, encryption
and domain logins, which the JavaScript clients lack or do partly.
`checkAvailability()` reports the integration unavailable when it isn't
installed; `backend/Dockerfile` installs it.

- **One command per process.** `smbclient` carries on after a failed command
  and can still exit with 0. After a failed `cd`, an `ls` lists the previous
  directory, and delete detection would then remove files that still exist.
  So each call runs one command with full paths, and any `NT_STATUS_` error in
  the output fails it.
- **Commands go through stdin.** `-c` splits on `;`, even inside quotes.
  Quotes and control characters can't be escaped, so `quote()` refuses them.
- **The password goes in the `PASSWD` environment variable**, never the
  arguments, which every process can see.
- Downloads go to a temporary directory that's removed afterwards.

A refused login, a missing share and an unreachable server throw
`FileServerUnavailableError`, which fails the task.

## Identity

The external id is the path inside the share, such as `/plans/2026.docx`. The
source is `smb://<host>/<share><path>`. Samba replaces names Windows doesn't
allow (such as ones with quotes) with a short name, and that's what's shown.

## Settings Outside the Form

`maxDepth` (default 20) and `maxFileBytes` (default 26214400) can only be set
through the API. Samba follows links by default, so `maxDepth` is also what
stops a link that points back at its own parent.

## Tests

`test/test.spec.ts` runs the integration against `test/fake-smbclient.js`,
which prints what the real one prints.
