# Notion Integration

Indexes the pages and database entries shared with a Notion internal
integration. One page is one result, and clicking it opens the page.

```
start -> readPages (10 ids per task)
```

- **start** lists every shared page with `POST /v1/search` (100 a page, no
  content), queues those whose `last_edited_time` changed, and removes saved
  pages that are no longer listed.
- **readPages** reads each page, its properties as `Name: value` lines, and
  its blocks with `GET /v1/blocks/<id>/children`, following `has_children` up
  to 5 levels. Child pages are results of their own, so only their title is
  kept. A page that answers 404 is removed.

Uses `Notion-Version: 2022-06-28`. Notion allows about three requests a second;
a 429 carries `Retry-After`, which the poller honours.

## Identity

`notion:<pageId>`. People are only ids without the "read user information"
capability, so there are no identities.

## Tests

`test/test.spec.ts` runs syncs against a fake workspace that answers like
Notion's API reference. Also tested against a real workspace on Dec 23,
2026: pages, edits, renames, archiving and search.
