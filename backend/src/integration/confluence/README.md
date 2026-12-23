# Confluence Integration

Indexes the pages and blog posts of Confluence Cloud spaces. One page is one
result, and clicking it opens the page. Marked `"edition": "enterprise"`.

## Task Flow

```
start -> listPages (per space, for pages and for blog posts) -> listPages (next cursor)
                                                             -> readPages (25 ids)
                                                             -> removeMissingPages (after the last page)
```

- **start** lists the spaces (`/wiki/api/v2/spaces`, only `global` ones when
  none are chosen) and removes the pages of spaces no longer listed.
- **listPages** lists 250 pages without their text, and queues the new ones and
  those whose `version.number` changed.
- **readPages** reads them with `body-format=storage`, and turns the storage
  format into text with `confluenceToText`, which keeps code blocks and drops
  macro settings.
- **removeMissingPages** lists the ids again and removes saved pages that
  aren't there.

Cursors come from `_links.next`. Authors are read with `POST /users-bulk`.

## Identity

`confluence:<spaceId>:<pages|blogposts>:<pageId>`. The timestamp is the last
edit.

## Tests

`test/test.spec.ts` runs syncs against a fake site that answers like
Confluence Cloud's REST API v2 reference. Also tested against a real site on
Dec 23, 2026: pages, deletes and search.
