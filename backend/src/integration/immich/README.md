# Immich Integration

Indexes the captions (Immich's "description") on photos and videos, with the
place and the recognised people. Photos without a caption are skipped, and the
photos themselves are never downloaded.

```
start -> listAssets (page 2) -> listAssets (page 3) -> ...
```

Each task reads one page of 1000 from `POST /api/search/metadata` with
`withExif` and `withPeople`. Immich doesn't say when only a caption changed,
so every sync lists the whole library, and saves only captions whose
`contentHash` changed. The ids captioned so far ride along in the task's
payload; the last page removes known ids that weren't among them (deleted,
trashed or cleared).

The API key needs `asset.read` and `user.read`, sent as `x-api-key`. The id is
`immich:<assetId>`.

## Tests

`test/test.spec.ts` covers paging, edits and removals against answers shaped
like Immich's API reference. The sync was also run against a real Immich 4.0.1
with a key holding only those two permissions: captions, edits, cleared
captions, trash and restore, permanent deletes, a bad key (401) and a server
that's down.
