# subtitle-downloader

A small lab script that searches OpenSubtitles and downloads matching `.srt`
files into `data/`. Supports a plain title search, or pulling every episode
of a TV show.

Uses [node-subtitler](https://github.com/divhide/node-subtitler) (published
to npm as `subtitler`), which talks to the legacy OpenSubtitles XML-RPC API.

## Setup

```bash
npm install
```

## Usage

### Search by title

```bash
node index.js "<search text>" [--lang eng] [-n 5]
```

- `--lang` - OpenSubtitles language code (defaults to `eng`). Common codes:
  `eng`, `por`, `pob` (Brazilian Portuguese), `fre`, `spa`.
- `-n` - how many subtitles to download (defaults to `5`).

Example:

```bash
node index.js "Ice Age" --lang eng -n 10
```

Downloaded `.srt` files are saved into `subtitle-downloader/data/`.

### Download a whole show

```bash
node index.js show <imdb id> [--lang eng] [-n 1] [--seasons 1-3] [--episodes 1-24]
```

- `<imdb id>` - the show's IMDb id, digits only or `tt`-prefixed (e.g.
  `903747` or `tt0903747`). Find it in the show's imdb.com URL:
  `imdb.com/title/tt0903747/`.
- `--seasons` - season number(s) to fetch, e.g. `1`, `1-3`, or `1,3,5`
  (defaults to `1`).
- `--episodes` - episode number(s) per season, same format as `--seasons`
  (defaults to `1-24`).
- `-n` - how many subtitle uploads to keep per episode, ranked by download
  count (defaults to `1`, i.e. just the most-downloaded upload).

Example:

```bash
node index.js show tt0903747 --seasons 1-2 --episodes 1-13
```

This queries OpenSubtitles per season/episode using the IMDb id and saves
results into `subtitle-downloader/data/<imdb id>/Season <NN>/`. There's a
400ms delay between each per-episode request as a courtesy to the free API.

**Why an IMDb id and not a show name:** OpenSubtitles' `SearchSubtitles` call
ignores `season`/`episode` filters whenever a free-text `query` is also
present, so there's no reliable way to combine a show name with season/
episode filtering. Searching by `imdbid` + `season` + `episode` instead
returns precise per-episode results, but only if the `imdbid` is zero-padded
to 7 digits - the script handles that padding automatically.

## Known limitations (first pass)

- `node-subtitler` logs in anonymously against OpenSubtitles' old XML-RPC
  endpoint using a hardcoded client identifier baked into the library. That
  endpoint has been deprecated in favor of the REST API at
  opensubtitles.com, so login or search calls may fail if OpenSubtitles has
  tightened restrictions on the legacy API.
- No retry logic or dedupe against files already in `data/`.
- `show` mode's default `--episodes 1-24` is a guess; shows with more
  episodes per season need an explicit `--episodes` range.
- Only searches by title/IMDb id; the library also supports searching by
  local file hash, which this script doesn't expose.
