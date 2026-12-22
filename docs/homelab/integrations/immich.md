---
title: Immich
sidebar_label: Immich
unlisted: true
---

# Immich

Indexes the captions you write on your photos and videos in Immich, so you can find them by what you wrote.

**Objective:** make your Immich captions searchable in Yew Search.

**Done when:** a photo you captioned shows up when you search for words in its caption.

## Before You Start

Create an API key in Immich. It only needs to read:

1. In Immich, click your profile picture, then **Account Settings > API Keys**.
2. Click **New API Key** and name it, such as "Yew Search".
3. Under permissions, choose only **asset.read** and **user.read**, then click **Create** and copy the key.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Immich**.
2. Optionally, enter a **Name**.
3. Enter the **Server URL**, the address you open Immich at, such as `https://photos.example.com`.
4. Paste the **API Key**.
5. Click **Add Integration**.

## What It Indexes

- Every photo and video in your library that has a caption (Immich calls it a description). Ones without a caption are skipped.
- The place it was taken and the names of the people Immich recognized in it, next to the caption.
- The photos themselves aren't read or copied.

Clicking a result opens the photo in Immich.

Each sync goes through your whole library, and saves only captions that are new or changed. A caption you clear, or a photo you move to the trash or delete, is removed on the next sync. Restoring it from the trash brings it back.

Everyone you share this integration with can find every caption it indexed.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The API key was deleted. Create a new one and update the integration's settings.

**Some captions are missing.** Check the key has the **asset.read** permission, and that the photos belong to the account the key was made in. Photos in the locked folder aren't indexed.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
