# Jellyfin Subtitles Integration

Indexes the **text** subtitles from a [Jellyfin](https://jellyfin.org) media
server so your library becomes searchable by spoken dialogue. It only indexes
subtitles — no other media metadata.

## How it works

The integration is fully self-contained and runs on the existing polling
system. It uses the Jellyfin HTTP API via the backend's built-in `fetch` (no
extra dependencies).

Task flow (queue-based, never one big pull):

```
start -> listItems (one per page) -> downloadSubtitle (one per track)
```

- **listItems** — pages through `/Items` (`Recursive=true`,
  `IncludeItemTypes=Movie,Episode`, `Fields=MediaSources`). For each item it
  walks every `MediaSource` and its `MediaStreams`, keeping only subtitle
  streams Jellyfin reports as text (`IsTextSubtitleStream`). It enqueues a
  `downloadSubtitle` task per new/changed track, emits deletes for tracks that
  disappeared from an item still present, and enqueues the next page.
- **downloadSubtitle** — fetches the track as SRT from
  `/Videos/{itemId}/{mediaSourceId}/Subtitles/{streamIndex}/Stream.srt`, strips
  cue numbers / timestamps / tags down to plain dialogue, and emits it as
  indexed content.

## Content shape

- `title` — `Series - S01E02 - Episode Name [eng]` (or the movie name).
- `body` — the cleaned subtitle dialogue (this is what gets indexed).
- `source` — a deep link back to the item in the Jellyfin web UI.
- `metadata` — item/stream ids, language, codec, forced/SDH flags, item Etag.
  (Metadata is stored but **not** indexed, which is why the dialogue lives in
  `body`.)

The external id is `jellyfin:<itemId>:<mediaSourceId>:<streamIndex>`.

## Incremental sync

Re-polls only re-download a track when the item's `Etag` changed, so after the
first full run the per-track ffmpeg text conversion on the Jellyfin server is
near-zero even on a frequent poll interval.

## Authentication

Uses a Jellyfin API key (or user access token) sent as
`Authorization: MediaBrowser Token="<key>"`. A dashboard API key is
recommended — it sees the whole library. Jellyfin 12 rejects the legacy
`X-Emby-Token` header and `api_key` query param, so the integration always uses
the `Authorization` header form (also accepted by 10.x).

## Scope / known limitations (v1)

- **Text subtitles only.** Image-based tracks (PGS, VobSub/DVDSUB) are skipped —
  they are bitmaps and Jellyfin has no OCR, so they can't be read as text.
- **Indexes all languages.** Language/forced/SDH filtering is a planned
  iteration; v1 indexes every text track.
- **Does not trigger remote subtitle downloads.** It only reads subtitles
  already attached to the media (embedded tracks and external sidecar files).
- **Whole-item deletion** (an item removed from the library entirely) is not
  reconciled in v1; per-item track removal is.

## Configuration

| Field               | Required | Notes                                                 |
| ------------------- | -------- | ----------------------------------------------------- |
| Jellyfin Server URL | yes      | Base URL, no trailing path.                           |
| API Key             | yes      | Dashboard API key (recommended) or user access token. |
| User ID             | no       | Only for a per-user access token.                     |
| Item Types          | no       | Defaults to `Movie,Episode`.                          |
| Page Size           | no       | Defaults to `200`.                                    |

## Testing

Deterministic unit tests (`test/`) mock `fetch`, so no live Jellyfin server is
required. They run in the backend suite via the `*.spec.ts` entry files.
