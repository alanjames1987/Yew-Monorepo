---
title: Google Drive
sidebar_label: Google Drive
---

# Google Drive

Indexes your Google Docs, Sheets and Slides, and the documents and text files you keep in Google Drive. You connect it by signing in with Google.

**Objective:** connect a Google Drive to Yew Search.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your files show up in search.

Yew Search asks Google for read-only access to your files. It can't create, change or delete them.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

:::tip Already set up Gmail or Google Calendar?
You can reuse its Google Cloud project and OAuth client. Enable the **Google Drive API** in the same project ([step 1](#1-create-a-google-cloud-project)), add the Google Drive redirect URI to the same client ([step 3](#3-create-the-oauth-client)), then continue from [step 4](#4-configure-google-drive-in-yew-search) with the same Client ID and Client Secret.
:::

## Why This Needs Setup

Google only lets an app read your files after you sign in and approve it, and the app has to be registered with Google. Yew Search doesn't ship a shared registration. Each install uses its own, which you create in a Google Cloud project. It's free, and it means your files go straight from Google to your server.

You do this once per install. The same Google client works for Google Drive, [Gmail](/homelab/integrations/gmail) and [Google Calendar](/homelab/integrations/google-calendar).

## Before You Start

Decide the address of your backend, because Google needs it now and only accepts an `https` address or `localhost`:

- **Using Yew Search only on the machine it runs on:** the default `http://localhost:8443` works.
- **Using Yew Search from other devices:** put the backend behind HTTPS first, and set `BACKEND_URL` and `OAUTH_REDIRECT_BASE_URL` in `docker-compose.yaml` to that address. A plain LAN address such as `http://192.168.1.50:8443` doesn't work. See [Reaching Yew Search From Another Machine](/homelab/installation/docker#reaching-yew-search-from-another-machine).

In the steps below, `<BACKEND_URL>` means that value. Yew Search builds the redirect address from `OAUTH_REDIRECT_BASE_URL`, so keep it the same as the backend's `BACKEND_URL`.

## 1. Create a Google Cloud Project

1. Go to the [Google Cloud console](https://console.cloud.google.com/) and sign in.
2. Create a new project, such as "Yew Search".
3. Open **APIs & Services > Library**, search for **Google Drive API**, and click **Enable**.

{/* Screenshot: enabling the Google Drive API in the API Library. */}

## 2. Set Up the Consent Screen

1. Open **Google Auth Platform** (shown as **OAuth consent screen** in some menus) and click **Get Started**.
2. Enter an app name, such as "Yew Search", and your email address.
3. For **Audience**, choose **External**.
4. Finish the setup.
5. Under **Audience > Test users**, add the Google account whose files you want to index.

Leave the app in **Testing**. Publishing it would require a review by Google, which a personal install doesn't need.

{/* Screenshot: the Test users section with an account added. */}

## 3. Create the OAuth Client

1. Open **Clients** and click **Create Client**.
2. For **Application type**, choose **Web application**.
3. Under **Authorized redirect URIs**, add:

   ```
   <BACKEND_URL>/v1/user-integration/oauth/google-drive/callback
   ```

   With the default address that's `http://localhost:8443/v1/user-integration/oauth/google-drive/callback`. The address must match `OAUTH_REDIRECT_BASE_URL` exactly, including `http` or `https` and the port. If you'll also use Gmail or Google Calendar, add their redirect URIs now too.

4. Click **Create**, then copy the **Client ID** and **Client Secret**.

{/* Screenshot: the redirect URI field filled in. */}

## 4. Configure Google Drive in Yew Search

1. In Yew Search, open **Browse Integrations**.
2. Next to **Google Drive**, click **Configure Integration**.
3. Paste the **Google OAuth Client ID** and **Google OAuth Client Secret**, then click **Save Configuration**.

{/* Screenshot: the "Configure Google Drive" dialog. */}

The secret is stored and never shown again. To change it later, click the pencil icon next to Google Drive and confirm with **Yes - Reconfigure**, then click **Update Configuration**. Reconfiguring replaces the saved client, and any connected account has to sign in again before it can sync.

## 5. Connect Your Account

1. Click **Add Integration** next to Google Drive.
2. Optionally, enter a **Name**, then click **Connect to Google Drive**. Google's sign-in opens in a new tab. Don't click the **Add Integration** button below it: that saves an integration without signing in to Google, which can't sync.
3. Sign in with a test user from step 2.
4. Google warns that it hasn't verified the app. That's expected for an app in Testing: click **Continue**.
5. Approve the access Yew Search asks for.

Google sends you back to Yew Search, which opens the new integration's page and starts the first sync.

## What It Indexes

- Google Docs, Sheets and Slides, PDF, Word, Excel and PowerPoint files (`.docx`, `.xlsx`, `.pptx`), and text files. Photos, videos, Google Forms and drawings aren't indexed.
- Files you own, opened or that were shared directly with you, and every file in the shared drives you're a member of. A file inside a folder someone shared with you may only appear once you've opened it.
- The title is the file name. The file's text is searchable, up to 900,000 characters (a few hundred pages), and so are its owner and the last person who changed it.
- Files over 25 MB, Google files too large for Google to convert (10 MB), files whose owner doesn't allow downloads, and scans with no text can be found by name only.

Clicking a result opens the file in Google Drive.

After the first sync, each sync only reads what changed. A file you delete or put in the trash is removed from search on the next sync. The files inside a folder you trash can take up to a day longer.

Everyone you share this integration with can find every file it indexed. Yew Search doesn't copy Google Drive's own sharing settings.

## Troubleshooting

**Google shows "redirect_uri_mismatch".** The redirect URI in your Google client doesn't match `OAUTH_REDIRECT_BASE_URL` in `docker-compose.yaml`. Compare the two character by character, including the protocol, the port and any trailing slash.

**Google shows "Access blocked" or "access_denied".** The account you signed in with isn't a test user. Add it under **Audience > Test users**.

**The integration shows ⚠ Needs re-auth after a week.** Google expires sign-ins for apps in Testing after 7 days. Open the integration in [My Integrations](/homelab/integrations/my-integrations) and click **Re-authenticate**.

**Yew Search shows "OAuth session expired. Please try again."** The sign-in took more than 5 minutes. Start again from **Add Integration**.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
