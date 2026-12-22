---
title: Network Share (SMB)
sidebar_label: Network Share (SMB)
---

# Network Share (SMB)

Downloads documents and text files from a shared folder on a NAS, a Windows PC or a Samba server, and indexes them.

**Objective:** index the documents and text files on a network share in Yew Search.

**Done when:** your files show up in search results.

## Before You Start

You need the server's address, the name of the shared folder, and an account that can read it. An account that can only read is enough: Yew Search never changes anything on the share.

The server must be reachable from the machine Yew Search runs on, and must support SMB 2 or newer. SMB 1, which very old devices use, isn't supported.

:::note Running the backend without Docker
Yew Search reads shares with `smbclient`. The Docker image includes it. When you run the backend yourself, install it on that machine, for example with `apt install smbclient`.
:::

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Network Share (SMB)**.
2. Optionally, enter a **Name**, such as "Office NAS".
3. Fill in **Server** and **Share**. For a folder that Windows shows as `\\nas\documents`, the server is `nas` and the share is `documents`.
4. Fill in **Username** and **Password**, or leave both empty if the share allows guests.
5. Set **Base Directory** to the folder to start in, and **File Types** if you only want some kinds of file.
6. Choose a **Refresh Mode** (see [Refresh Mode](#refresh-mode)).
7. Click **Add Integration**.

The first sync starts in the background. To index several shares, add the integration once for each.

| Field | Default | What it does |
|---|---|---|
| Server | (required) | The server's name or IP address, such as `nas.example.com` |
| Share | (required) | The name of the shared folder, without the server or any slashes |
| Username | (guest) | Leave it empty to connect as a guest |
| Password | (none) | |
| Domain | (none) | Only for Windows domain accounts |
| Port | `445` | The server's port |
| Base Directory | `/` | The folder inside the share to start in |
| File Types | (all) | Comma-separated extensions to download, such as `.pdf,.docx,.txt`. Leave it empty to download PDF, Word, Excel and PowerPoint files (`.pdf`, `.docx`, `.xlsx`, `.pptx`) and files with common text extensions (such as `.txt`, `.md`, `.csv`, `.json`, source code and subtitle files). The older `.doc`, `.xls` and `.ppt` formats can't be read. Don't list them here: a listed type is read as plain text, which for these formats is mostly gibberish. Files with no extension, such as `Makefile`, are skipped. |
| Scan subdirectories | on | Also scan the folders under the base directory |
| Refresh Mode | `new_only` | Which files to download again on later syncs (see [Refresh Mode](#refresh-mode)) |
| Refresh Interval (Minutes) | `1440` | With `stale_only`, how old a file must be before it's downloaded again |

## What It Indexes

- Files up to 25 MB. Larger files are skipped.
- Folders up to 20 levels below the base directory. Recycle bins and the folders Windows and NAS systems keep for themselves are skipped.
- The title is the file name, and the result shows where the file is, such as `smb://nas/documents/plan.docx`. The file's text and its location are searchable, up to 900,000 characters of text (a few hundred pages).
- A file with no readable text, such as a scanned PDF or one that needs a password, can be found by its name and location only.
- When a file or folder is removed from the share, Yew Search removes it from search. If the whole base directory is suddenly empty, nothing is removed, in case a disk just isn't mounted. Files are removed again once it lists something.

Everyone you share this integration with can find every file it indexed. Yew Search doesn't copy the share's own file permissions.

Results open inside Yew Search, in a side panel on the search page.

## Refresh Mode

**Refresh Mode** decides which files are downloaded again on later syncs.

| Value | What it does |
|---|---|
| `new_only` | New files are downloaded, and so are files whose size or modified time changed. Unchanged files are skipped. |
| `stale_only` | Like `new_only`, plus any file Yew Search copied longer ago than **Refresh Interval (Minutes)**. |
| `always` | Every file is downloaded again on every sync. |

How often a sync runs is set separately, on the integration's **Sync Settings** tab in [My Integrations](/homelab/integrations/my-integrations#sync-settings).

## Troubleshooting

| Error contains | What to check |
|---|---|
| `NT_STATUS_LOGON_FAILURE` | The username, password or domain is wrong |
| `NT_STATUS_BAD_NETWORK_NAME` | There's no share with that name on the server |
| `NT_STATUS_ACCESS_DENIED` | The account can't read the share or the base directory |
| `NT_STATUS_OBJECT_NAME_NOT_FOUND` | The base directory doesn't exist |
| `Connection to ... failed` | The server's address or port is wrong, or a firewall blocks it |

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
