# Jellyfin Subtitles Integration

Indexes the subtitle tracks in a [Jellyfin](https://jellyfin.org) library so
it's searchable by dialogue. One track is one result, and clicking it opens
the item in Jellyfin's web UI. Only subtitles are indexed, no other media
metadata. Text tracks are downloaded as SRT; image tracks (DVD and Blu-ray)
are OCR'd on the Yew server.

Talks to the Jellyfin HTTP API with the built-in `fetch`.

## Task Flow

```
start -> listItems (page 1) -> downloadSubtitle (one per new or changed track)
                            -> listItems (next page)
                            -> detectRemovedItems (after the last page)
```

- **start** runs `listItems` at `startIndex` 0 inline.
- **listItems** reads one page of `/Items` (`Recursive=true`,
  `IncludeItemTypes=<itemTypes>`, `Fields=MediaSources`, sorted by id,
  `pageSize` per page). For every `MediaSource` stream it keeps text tracks
  (`IsTextSubtitleStream`, or a known text codec) and image tracks
  (`dvd_subtitle`, `dvdsub`, `vobsub`, `hdmv_pgs_subtitle`, `pgssub`, `pgs`).
  It then emits deletes for tracks gone from items still listed, queues a
  `downloadSubtitle` per track that needs one, and queues the next page or,
  on the last page, `detectRemovedItems`. A failed page is logged and the
  task returns what it has, without queueing `detectRemovedItems`.
- **downloadSubtitle** fetches
  `/Videos/{itemId}/{mediaSourceId}/Subtitles/{streamIndex}/Stream.srt` for a
  text track, or `Stream.sup` for an image track, which it OCRs to SRT. Cue
  numbers, timestamps, WEBVTT headers and inline tags are stripped to plain
  dialogue for the body; the timed cues are kept in metadata.
- **detectRemovedItems** removes the tracks of items no longer in Jellyfin
  (see [Deletes](#deletes)).

## Identity

The external id is `jellyfin:<itemId>:<mediaSourceId>:<streamIndex>`. The
timestamp is null.

## Content

- `title`: `Series - S01E02 - Episode Name [eng]`, or the movie name with the
  language.
- `body`: the cleaned dialogue.
- `source`: `<serverUrl>/web/#/details?id=<itemId>`.
- `metadata`: item and stream ids, item type, series, season and episode
  numbers, language, codec, forced and SDH flags, the item `Etag`, and
  `cues` (start, end and text, with the subtitle's own timestamps). Metadata
  isn't indexed, which is why the dialogue is in `body`.

`toSearchableText` adds the series name, capped at 50,000 characters.

## Change Detection

`downloadReason` decides per track: a new track downloads; a saved track
downloads again only when the item's current `Etag` differs from the one
saved in metadata; a force re-sync downloads every track. A track with no
`Etag` on either side is left alone, so frequent polls don't make Jellyfin
re-extract subtitles.

## Deletes

- **Tracks**: in `listItems`, for each item on the page,
  `getKnownExternalIds('jellyfin:<itemId>:')` ids that aren't among its
  current tracks are emitted as `deleted: true`.
- **Whole items**: `detectRemovedItems` lists every video item id in the
  library (`MediaTypes=Video`, 1,000 per page, ignoring `itemTypes` so a
  settings change never deletes content) and deletes the tracks of every
  known item that's gone. It deletes nothing if the listing fails, returns
  no items, or would remove more than 10% of the known items
  (`MAX_REMOVED_ITEM_FRACTION`), so an unmounted library isn't wiped.

## Image Subtitles

`src/image-subtitle-ocr.ts` turns an image track into SRT:

1. Jellyfin's `.sup` endpoint returns DVDSUB wrapped in MKV and PGS as a raw
   `.sup` stream; the format is detected from the first bytes. PGS is
   transcoded to dvdsub-in-MKV with `ffmpeg -copyts`, which keeps cue start
   times absolute.
2. `mkvextract` pulls out the VobSub `.idx`/`.sub`.
3. `subtile-ocr` OCRs it with Tesseract in the track's language (ISO 639-2,
   with the bibliographic codes mapped to Tesseract's, and English when the
   track has none).

Each command has a 15-minute timeout. `ocrThreads` (default 2) caps the OCR
step through `RAYON_NUM_THREADS` and `OMP_THREAD_LIMIT`. The tools come from
the backend image: the Dockerfile's `ocr-builder` stage compiles
`subtile-ocr`, and the runtime stage installs `mkvtoolnix`, `ffmpeg` and
`tesseract-ocr-all`. Only image tracks need them.

A track that fails OCR is logged with the item's name and skipped, so it
doesn't fail the sync. With `indexImageSubtitles` off, image tracks aren't
queued, but already-indexed ones are kept.

OCR tasks share `TASK_RUNNER_MAX_OCR_RUNS` across all workers (see
`_polling/README.md`).

## Authentication

A Jellyfin API key or user access token, sent as
`Authorization: MediaBrowser Token="<key>", Client="Yew Search", ...`.
Jellyfin 12 rejects the legacy `X-Emby-Token` header and `api_key` query
parameter; this form also works on 10.x. A dashboard API key sees the whole
library. `userId` is only for a per-user token and is added to `/Items`
calls. `validateAuthentication()` calls `/System/Info`.

A subtitle download that answers 429, 500, 502, 503 or 504, or fails on
the network, is rethrown: the task fails and Hatchet retries it. The
`HTTP <status>` error carries no status field, so the poller doesn't treat
it as retryable and marks the integration `error` until a later sync
succeeds. Any other error status emits nothing for that track.

## Configuration

| Field | Required | Notes |
|---|---|---|
| Jellyfin Server URL | yes | Base URL; trailing slashes are trimmed |
| API Key | yes | Dashboard API key (recommended) or user access token |
| User ID | no | Only for a per-user access token |
| Item Types | no | Defaults to `Movie,Episode` |
| Page Size | no | Defaults to `200` |
| OCR Threads | no | CPU threads per OCR job; defaults to `2` |
| Index Image Subtitles | no | On by default; off skips image tracks |

## Tests

Unit tests stub the Jellyfin API, so no server is needed: `test/test.ts`
(run by `test.spec.ts`), `test/delete-detection.ts` (run by
`delete-detection.spec.ts`) and `test/detect-removed-items.spec.ts`.
