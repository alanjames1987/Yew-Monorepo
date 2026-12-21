# FTP Integration

Walks an FTP server from a base directory and indexes its documents and text files. One
file is one result. FTP paths aren't browsable URLs, so the manifest sets
`display: "internal"` and results open in Yew's own panel.

Uses `basic-ftp`. The connection is opened in `initialize()` and closed in
`shutdown()`, so every task opens and closes its own connection.

## Task Flow

```
start -> listDirectory (base) -> downloadFile (one per file to fetch)
                              -> listDirectory (one per subdirectory)
```

- **start** runs `listDirectory` for `baseLocation` inline, in the same task.
- **listDirectory** lists the directory and:
  1. emits `deleted: true` for every saved file directly in this directory
     that's no longer listed, and every one under a removed subdirectory (see
     [Deletes](#deletes));
  2. keeps the files whose extension passes the filter, skips any whose
     listed size is over `maxFileBytes`, and queues a `downloadFile` for each
     one `shouldDownloadFile` approves (see [Refresh](#refresh));
  3. when `recursive` is on, queues a `listDirectory` for each subdirectory,
     skipping `.`, `..`, directories already visited on this path, and any
     past `maxDepth`.

  A listing error is logged and the task returns what it has, so one bad
  directory doesn't fail the sync.
- **downloadFile** lists the parent directory again for the file's size and
  modified time, streams the file, and stops if it grows past
  `maxFileBytes`. `extractFileText()` (`backend/src/common/file-text/`) turns it
  into text. A failed download is logged and emits nothing. A file that
  downloads but can't be read is saved with an empty body, so it's findable by
  name and isn't downloaded again on every sync.

A new sync starts once `pollIntervalMinutes` have passed since the last one
finished; the scheduler only checks `lastSyncAt`.

## Identity

The external id is the normalized full path, such as `/documents/report.txt`
(leading slash, collapsed slashes, no trailing slash). The timestamp is the
file's modified time from the listing.

## Content

- `title`: the file name.
- `body`: the file text, cut at 900,000 characters.
- `source`: the full path. `toSearchableText` adds it to title and body.
- `metadata`: `path`, `size`, `modifiedDate`, `mimeType`,
  `textFailure` (why there's no text, or `null`), `textTruncated`, and `diff` (hashes and added/removed line counts against the previous copy,
  or `null` for a new file).

## File Types

`fileTypes` is a comma-separated list; periods are stripped and extensions
lowercased, so `.MD, txt` becomes `md` and `txt`. Empty means
every type `isReadableFilename()` accepts: PDF, Word, Excel, PowerPoint and a
list of text extensions (subtitles, data, config, web, source code, shell,
SQL, logs and more). Files with no extension never match it.

## Refresh

`refreshMode` and `refreshIntervalMinutes` come from the credentials,
falling back to `user_integration.config`. For a file already saved:

- force re-sync (`forceRefetch`) or `always`: download;
- size or modified time differs from the saved metadata: download;
- `new_only` (default): otherwise skip;
- `stale_only`: otherwise download when the saved timestamp is older than
  `refreshIntervalMinutes` (default 1440, minimum 1).

A re-downloaded file goes through reconciliation, so a changed file updates
its row and an unchanged one is a no-op.

## Deletes

`listDirectory` compares `getKnownExternalIds('<dir>/')` with the files
listed. Ids in a subdirectory that still exists are left to its own task. Every listed file counts, not just ones that pass the
extension filter, so changing `fileTypes` doesn't delete anything. A
removed subdirectory never gets a task, so its parent deletes everything under
it. The exception is a base directory with nothing in it, which is more likely
a disk that isn't mounted: files in its subdirectories are kept.

## Settings Outside the Form

The manifest's `credentials` block declares `secure` (FTPS, default
`false`), `maxDepth` (default 8) and `maxFileBytes` (default 26214400), but
`controlFlow` doesn't include them, so the form can't set them. They can only
be set by sending them in `credentials` through the API
(`POST /v1/user-integration` or `PATCH /v1/user-integration/:id`).

The constructor applies the `maxFileBytes` default itself. It reads `maxDepth`
straight from the stored credentials: only `FtpAuthCredentials` applies that
default, and the task worker passes the raw stored object, so an integration
created from the form runs with no depth limit.

`port` does use the manifest default (21) through
`getCredentialWithManifestDefault`. `recursive` defaults to on, including
for integrations saved before the field existed.

## Tests

- `test/delete-detection.ts` (run by `delete-detection.spec.ts`) mocks
  `basic-ftp` and covers delete detection and the size limit.
- `test/test.ts` (run by `test.spec.ts`) runs against a real server and is
  skipped unless `RUN_FTP_INTEGRATION_TESTS=true`. Copy `.env.example` to
  `.env` and fill in the server details:

  ```bash
  cd backend
  RUN_FTP_INTEGRATION_TESTS=true npx jest src/integration/ftp/test/test.spec.ts
  ```

- `backend/test/v1/user-integration-content/ftp-reconciliation.e2e-spec.ts`
  runs reconciliation against a real database.
