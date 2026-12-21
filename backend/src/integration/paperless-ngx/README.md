# Paperless-ngx Integration

Indexes the documents in a Paperless-ngx archive through its REST API. One
document is one result, and clicking it opens it in Paperless-ngx. Paperless-ngx
has already read the text, with OCR for scans, so no file is downloaded.

## Task Flow

```
start -> readDocuments (20 ids per task)
```

- **start** lists every document's `id` and `modified` (1,000 per page), queues
  the new and changed ones, and removes saved ones that are gone. A document
  deleted while the pages are read can hide another, so a missing id is only
  removed once asking for it by id finds nothing.
- **readDocuments** reads the documents, and the names of the correspondents,
  document types and tags, which the API returns as ids.

`next` links are never followed, because behind a proxy they can name an address
only the server can reach. The page number is counted here instead.

## Identity

`paperless-ngx:<documentId>`. The timestamp is `created`, the document's own
date. Renaming a tag, type or correspondent doesn't change a document's
`modified`, so only a forced re-sync picks that up.

## Tests

`test/test.spec.ts` answers requests the way a real server did. The integration
was also run against Paperless-ngx 3.6.3: adding, renaming, adding a note,
deleting, a forced re-sync and a wrong token.
