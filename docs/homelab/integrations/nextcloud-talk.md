---
title: Nextcloud Talk
sidebar_label: Nextcloud Talk
---

# Nextcloud Talk

Indexes the chat messages in your Nextcloud Talk conversations. In Yew Search it's called **Nextcloud Talk - Password**, because you sign in with a Nextcloud app password. Yew Search only reads, and syncing never marks messages as read.

**Objective:** index your Nextcloud Talk messages in Yew Search.

**Done when:** your messages show up in search results.

## Before You Start

You need a Nextcloud server with Talk that Yew Search can reach, and your Nextcloud login name.

## 1. Create an App Password

1. In Nextcloud, open **Settings > Security**.
2. Under **Devices & sessions**, enter an app name such as "Yew Search" and click **Create new app password**.
3. Copy the password Nextcloud shows. It isn't shown again.

Use an app password, not your normal one. Your normal password won't work if you use two-factor sign-in, and an app password can be revoked on its own from the same **Devices & sessions** list.

{/* Screenshot: Nextcloud's Devices & sessions section. */}

## 2. Add the Integration in Yew Search

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Nextcloud Talk - Password**.
2. Optionally, enter a **Name**.
3. Enter the **Nextcloud Server URL**, your **Username** and the **App Password**.
4. Optionally, fill in **Conversations** to choose which conversations to index.
5. Click **Add Integration**.

The first sync starts in the background.

| Field | Default | What it does |
|---|---|---|
| Nextcloud Server URL | (required) | The address you open Nextcloud at, such as `https://nextcloud.example.com` |
| Username | (required) | Your Nextcloud login name |
| App Password | (required) | The app password from step 1 |
| Conversations | (empty) | Comma-separated conversation names or links, such as `Homelab, https://nextcloud.example.com/call/abcd1234`. Leave it empty to index every conversation you're in. |

An app password can do anything your account can, so revoke it from **Devices & sessions** if you stop using Yew Search.

## What It Indexes

- One result for each message, starting from the beginning of each conversation's history. The title says who wrote it and where, such as "Alan in Homelab". The text is the message, with mentions and shared file names filled in. A reply also shows the message it answers.
- The author and anyone mentioned are searchable by name.
- Clicking a result opens the message in Talk.
- Calls, joins, reactions, voice messages and recordings aren't indexed. Neither are messages set to expire.
- Edited messages are updated and deleted messages are removed. So are the messages of conversations you leave, that are deleted, or that you take out of **Conversations**, and everything before a cleared history.

## Troubleshooting

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
