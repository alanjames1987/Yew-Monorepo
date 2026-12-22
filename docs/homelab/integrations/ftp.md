---
title: FTP Server
sidebar_label: FTP Server
---

import DocVideo from '@site/src/components/DocVideo';

# FTP Server

Downloads documents and text files from an FTP server and indexes them.

**Objective:** index the documents and text files on an FTP server in Yew Search.

**Done when:** your files show up in search results.

:::warning FTP sends your password unencrypted
Yew Search connects with plain FTP. The form has no option for FTPS, so your username, password and files cross the network unencrypted. Use it only on a network you trust, and give Yew Search an account that can only read the folders you want indexed.
:::

## Before You Start

You need the FTP server's address and port, and a username and password that can read the folders you want indexed. The server must be reachable from the machine Yew Search runs on.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **FTP Server**.
2. Optionally, enter a **Name**, such as "Family photos FTP".
3. Fill in **FTP Host**, **Username** and **Password**, and **FTP Port** if it isn't `21`.
4. Set **Base Directory** to the folder to start in, and **File Types** if you only want some kinds of file.
5. Choose a **Refresh Mode** (see [Refresh Mode](#refresh-mode)).
6. Click **Add Integration**.

The first sync starts in the background.

| Field | Default | What it does |
|---|---|---|
| FTP Host | (required) | The server, such as `ftp.example.com` |
| FTP Port | `21` | The server's port |
| Username | (required) | |
| Password | (required) | |
| Base Directory | `/` | The folder to start in |
| File Types | (all) | Comma-separated extensions to download, such as `.pdf,.docx,.txt`. Leave it empty to download PDF, Word, Excel and PowerPoint files (`.pdf`, `.docx`, `.xlsx`, `.pptx`) and files with common text extensions (such as `.txt`, `.md`, `.csv`, `.json`, source code and subtitle files). The older `.doc`, `.xls` and `.ppt` formats can't be read. Don't list them here: a listed type is read as plain text, which for these formats is mostly gibberish. Files with no extension, such as `Makefile`, are skipped. |
| Scan subdirectories | on | Also scan the folders under the base directory |
| Refresh Mode | `new_only` | Which files to download again on later syncs (see [Refresh Mode](#refresh-mode)) |
| Refresh Interval (Minutes) | `1440` | With `stale_only`, how old a file must be before it's downloaded again |

<DocVideo src="/video/ftp-integration.mp4" title="Adding an FTP server, starting a sync with Sync now, and the synced files on the integration page" />

## What It Indexes

- Files up to 25 MB. Larger files are skipped.
- Folders up to 8 levels below the base directory.
- The title is the file name, and the result shows the file's path. The file's text and its path are searchable, up to 900,000 characters of text (a few hundred pages).
- A file with no readable text, such as a scanned PDF or one that needs a password, can be found by its name and path only.
- When a file or folder is removed from the server, Yew Search removes it from search. If the whole base directory is suddenly empty, nothing is removed, in case a disk just isn't mounted. Files are removed again once it lists something.

FTP results open inside Yew Search, in a side panel on the search page, since there's no web page to link to.

## Refresh Mode

**Refresh Mode** decides which files are downloaded again on later syncs.

| Value | What it does |
|---|---|
| `new_only` | New files are downloaded, and so are files whose size or modified time changed. Unchanged files are skipped. |
| `stale_only` | Like `new_only`, plus any file Yew Search copied longer ago than **Refresh Interval (Minutes)**. |
| `always` | Every file is downloaded again on every sync. |

How often a sync runs is set separately, on the integration's **Sync Settings** tab in [My Integrations](/homelab/integrations/my-integrations#sync-settings).

## Troubleshooting

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
