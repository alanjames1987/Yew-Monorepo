# Dropbox Integration

Indexes the documents and text files in a Dropbox. Clicking a result opens the
file's preview on dropbox.com.

Walking folders, downloading, reading text and removing deleted files are
`FileServerIntegration`'s job (`_base/file-server.ts`), shared with FTP, SMB
and S3. `src/dropbox-api.ts` lists and downloads.

## Dropbox

- OAuth through `_base/oauth.ts`, with `token_access_type=offline` so Dropbox
  returns a refresh token. Each user registers their own app.
- `POST /2/files/list_folder` and `/continue` list one folder. Its root is `''`.
- Files with `is_downloadable: false` (Paper docs) are left out.
- `POST content.dropboxapi.com/2/files/download` takes its argument as JSON in
  the `Dropbox-API-Arg` header, where non-ASCII characters must be escaped.
- A 401 or a rate limit fails the sync, keeping the status and `Retry-After`
  for the poller, instead of the base skipping one folder or file.

## Tests

`test/test.spec.ts` covers listing, paging, downloads and rate limits against
answers shaped like Dropbox's API v2 reference. Not yet tried against a real
account; the manifest's `notice` says so.
