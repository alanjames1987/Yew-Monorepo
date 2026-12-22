---
title: Nextcloud Notes
sidebar_label: Nextcloud Notes
---

# Nextcloud Notes

Indexes the notes you keep in the Nextcloud Notes app. In Yew Search it's called **Nextcloud Notes - Password**, because you sign in with a Nextcloud app password.

**Objective:** make your Nextcloud notes searchable in Yew Search.

**Done when:** your notes show up in search results.

## Before You Start

You need a Nextcloud server with the **Notes** app installed that Yew Search can reach, and your Nextcloud login name.

## 1. Create an App Password

1. In Nextcloud, open **Settings > Security**.
2. Under **Devices & sessions**, enter an app name such as "Yew Search" and click **Create new app password**.
3. Copy the password Nextcloud shows. It isn't shown again.

Use an app password, not your normal one. Your normal password won't work if you use two-factor sign-in, and an app password can be revoked on its own from the same **Devices & sessions** list. If you already made one for another Nextcloud integration, you can reuse it.

## 2. Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Nextcloud Notes - Password**.
2. Optionally, enter a **Name**.
3. Enter the **Nextcloud Server URL**, the address you open Nextcloud at, such as `https://nextcloud.example.com`.
4. Enter your **Username** and paste the **App Password**.
5. Click **Add Integration**.

## What It Indexes

- Every note's title and text, in every category.
- Notes shared with you by others aren't included, because the Notes app only lists your own.

Clicking a result opens the note in Nextcloud.

Each sync reads only notes that changed. Notes you delete are removed on the next sync.

Everyone you share this integration with can find every note it indexed.

## Troubleshooting

**The sync fails with "the Notes app isn't installed".** Install **Notes** from Nextcloud's **Apps** page, or check the server address.

**The integration shows ⚠ Needs re-auth.** The app password was revoked. Create a new one and update the integration's settings.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
