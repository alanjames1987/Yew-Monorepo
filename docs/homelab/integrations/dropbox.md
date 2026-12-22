---
title: Dropbox
sidebar_label: Dropbox
---

# Dropbox

Indexes the documents and text files in your Dropbox. You connect it by signing in with Dropbox.

**Objective:** connect a Dropbox to Yew Search.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your files show up in search.

Yew Search asks Dropbox for read-only access to your files. It can't create, change or delete them.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

Decide the address of your backend, because Dropbox needs it now and only accepts an `https` address or `localhost`:

- **Using Yew Search only on the machine it runs on:** the default `http://localhost:8443` works.
- **Using Yew Search from other devices:** put the backend behind HTTPS first, and set `BACKEND_URL` and `OAUTH_REDIRECT_BASE_URL` in `docker-compose.yaml` to that address. A plain LAN address such as `http://192.168.1.50:8443` doesn't work. See [Reaching Yew Search From Another Machine](/homelab/installation/docker#reaching-yew-search-from-another-machine).

In the steps below, `<BACKEND_URL>` means that value.

## 1. Create a Dropbox App

1. Open the [Dropbox App Console](https://www.dropbox.com/developers/apps) and click **Create app**.
2. Choose **Scoped access** and **Full Dropbox**, name it, such as "Yew Search (your name)", and click **Create app**. App names have to be unique across Dropbox.
3. On the **Permissions** tab, tick **files.metadata.read**, **files.content.read** and **account_info.read**, and click **Submit**.
4. On the **Settings** tab, under **Redirect URIs**, add:

   ```
   <BACKEND_URL>/v1/user-integration/oauth/dropbox/callback
   ```

5. Copy the **App key** and **App secret** from the same tab.

Leave the app in development. That's enough for your own account and a few others; Dropbox only reviews apps that many people use.

## 2. Configure Dropbox in Yew Search

1. In Yew Search, open **Browse Integrations**.
2. Next to **Dropbox**, click **Configure Integration**.
3. Paste the **Dropbox App Key** and **Dropbox App Secret**, then click **Save Configuration**.

## 3. Connect Your Account

1. Click **Add Integration** next to Dropbox.
2. Optionally, enter a **Name**, then click **Connect to Dropbox**. Dropbox's sign-in opens in a new tab.
3. Sign in and click **Allow**.

Dropbox sends you back to Yew Search, which opens the new integration's page and starts the first sync.

## What It Indexes

- Files up to 25 MB. Larger files are skipped.
- Folders up to 20 levels below the base directory. Paper docs aren't indexed, because Dropbox can only export them.
- The title is the file name, and clicking a result opens the file's preview on dropbox.com. The file's text and its location are searchable, up to 900,000 characters of text (a few hundred pages).
- A file with no readable text, such as a scanned PDF or one that needs a password, can be found by its name and location only.
- When a file or folder is deleted from Dropbox, Yew Search removes it from search. If the whole base directory is suddenly empty, nothing is removed, in case a disk just isn't mounted. Files are removed again once it lists something.

Everyone you share this integration with can find every file it indexed. Yew Search doesn't copy Dropbox's own sharing settings.

It indexes your whole Dropbox, including folders others shared with you that you added to it. Each sync downloads only files that are new or changed.

## Troubleshooting

**Dropbox says the redirect URI isn't valid.** The address added in step 1 doesn't match `<BACKEND_URL>` exactly, including `http` or `https` and the port.

**The integration shows ⚠ Needs re-auth.** The app was disconnected from your account, or its permissions changed. Click **Connect to Dropbox** again.

**A sync stops with "too_many_requests".** Dropbox limits how fast an app can read. Yew Search waits and tries again.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
