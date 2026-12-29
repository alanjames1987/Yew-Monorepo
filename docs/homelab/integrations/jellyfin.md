---
title: Jellyfin
sidebar_label: Jellyfin
---

# Jellyfin

Indexes the descriptions and subtitles in a Jellyfin media library, so you can search your movies and shows by what they're about, who's in them, and what's said in them.

**Objective:** index your Jellyfin library in Yew Search.

**Done when:** searching an actor's name or a line of dialogue finds the movie or episode.

## Before You Start

You need a Jellyfin server that Yew Search can reach, and an administrator account on it to create an API key.

## 1. Create a Jellyfin API Key

1. In Jellyfin, open **Dashboard > API Keys**.
2. Click **+** to add a key, and name it "Yew Search".
3. Copy the key.

A dashboard API key can see the whole library, which indexing needs.

{/* Screenshot: Jellyfin's API Keys page. */}

## 2. Add the Integration in Yew Search

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Jellyfin**.
2. Optionally, enter a **Name**.
3. Enter the **Jellyfin Server URL**, such as `https://jellyfin.example.com`, with no path.
4. Paste the **API Key**.
5. Decide whether to **Index Image Subtitles** (see [Image Subtitles](#image-subtitles)).
6. Leave **Index Descriptions** on, unless you want to search subtitles only.
7. Click **Add Integration**.

The first sync starts in the background. A large library takes a while, especially with image subtitles on.

| Field | Default | What it does |
|---|---|---|
| Jellyfin Server URL | (required) | Your server's base URL, such as `https://jellyfin.example.com`, with no path |
| API Key | (required) | A key from Jellyfin's **Dashboard > API Keys** |
| User ID | (empty) | Only needed if you use a per-user access token instead of a dashboard API key |
| Item Types | `Movie,Episode,Series,Season` | Comma-separated Jellyfin item types to index. Add `Video` for home videos |
| Page Size | `200` | How many library items to request at a time |
| OCR Threads | `2` | CPU threads for each image-subtitle job |
| Index Image Subtitles | on | Also read image-based subtitles (DVD and Blu-ray) with OCR |
| Index Descriptions | on | Also index each title's description, cast and crew, genres and studios |

## What It Indexes

- One result for each subtitle track, so a movie with English and French subtitles gives two results. The title looks like `Series - S01E02 - Episode [eng]`. The text starts with the item's description, then the dialogue without timestamps.
- One result for each movie or episode with no subtitles, with just its description, so those are searchable too.
- One result for each series, and for each season that has its own description in Jellyfin.
- A description has the overview, taglines, genres, the cast with their roles, guest stars, directors, writers, studios, tags and original title. What you've watched or favourited isn't indexed.
- Clicking a result opens the item's page in Jellyfin.
- A track is downloaded again only when Jellyfin reports the item changed. When only a description changes, the result is updated without downloading the subtitles again.
- Items and tracks removed from the library are removed from search. As a safety check, if more than 10% of the items Yew Search knows about disappear in one sync, Yew Search removes none of them. This keeps a library that's briefly unmounted or unreachable from being wiped from search.

## Image Subtitles

Text subtitles are cheap to index. Image subtitles (DVD and Blu-ray formats) have to be read with OCR on your server, which uses a lot of CPU. OCR reads each track in its own language and falls back to English, and each job stops after 15 minutes. Each job uses about twice its **OCR Threads** setting in CPU cores, so keep it low on a machine that runs other services, or turn **Index Image Subtitles** off.

## Troubleshooting

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
