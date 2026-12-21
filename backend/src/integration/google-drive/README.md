# Google Drive Integration

Indexes Google Docs, Sheets and Slides, and uploaded documents and text files,
from the user's My Drive and every shared drive they're in. One file is one
result, and clicking it opens the file in Google Drive.

It has only run against a simulated Drive so far (see [Tests](#tests)). The
manifest's `notice` says so; remove it once it has synced a real account.

## Task Flow

```
start -> listFiles (per drive)   -> listFiles (next page), downloadFile (per file)
                                 -> removeMissingFiles (after the last page)
      -> listChanges (per drive) -> listChanges (next page), downloadFile (per file)
```

- **start** lists the shared drives and queues one task per drive, plus My
  Drive (`my-drive`): `listChanges`, or `listFiles` when there's no change token
  yet, the last full listing is over a day old, or a re-sync is forced. It
  removes the files of shared drives the user is no longer in.
- **listFiles** queues a download for each readable file that's new or whose
  `modifiedTime` differs. The change token is read before the first page, so
  nothing that changes during the listing is missed, and saved with the last.
- **listChanges** does the same for changes, and removes files that were removed
  or trashed. When Google no longer has the changes, everything is listed again.
- **removeMissingFiles** lists the drive again and removes saved files that
  aren't in it, unless Google says the list is incomplete. This catches the
  files inside a trashed folder, which the changes feed doesn't mention.
- **downloadFile** downloads the file, or exports it: Docs and Slides as text,
  Sheets as `.xlsx`. A file whose text can't be read is saved by name.

## Identity

`google-drive:<drive>:<fileId>`, so a drive's files can be found by prefix. A
file moved to another drive is removed from one and added to the other.

## Sign-In

`_base/oauth.ts` handles signing in, refreshing tokens and errors. The scope is
`drive.readonly`. Google answers some rate limits with 403, which `OAuthClient`
marks as retryable; any other 403 on a download means the file can't be read.

## Tests

`test/test.spec.ts` runs whole syncs against an in-memory Drive. The endpoints,
parameters and fields were checked against Google's API description
(`https://www.googleapis.com/discovery/v1/apis/drive/v3/rest`) in December 2026.
