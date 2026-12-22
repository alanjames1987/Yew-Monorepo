---
title: Slack
sidebar_label: Slack
---

# Slack

Indexes the messages in your Slack channels, with their replies.

**Objective:** make your Slack conversations searchable in Yew Search.

**Done when:** messages from your channels show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

Yew Search reads Slack through a small Slack app that you create in your own workspace. Slack lets apps made for one workspace read messages much faster than apps shared between workspaces. Depending on your workspace's settings, an admin may need to approve it.

1. Open [api.slack.com/apps](https://api.slack.com/apps), click **Create New App**, and choose **From a manifest**.
2. Choose your workspace, then replace the manifest with this:

   ```yaml
   display_information:
     name: Yew Search
     description: Makes your messages searchable in Yew Search. Only reads.
   oauth_config:
     scopes:
       user:
         - channels:history
         - channels:read
         - groups:history
         - groups:read
         - im:history
         - im:read
         - mpim:history
         - mpim:read
         - users:read
         - users:read.email
   settings:
     org_deploy_enabled: false
     socket_mode_enabled: false
     token_rotation_enabled: false
   ```

3. Click **Create**, then **Install to Workspace**, and allow it.
4. Under **OAuth & Permissions**, copy the **User OAuth Token**. It starts with `xoxp-`.

The token reads as you: the channels you're in, and the direct messages you choose to include. It can't post or change anything.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Slack**.
2. Optionally, enter a **Name**.
3. Paste the **User Token**.
4. Click **Add Integration**.

The first sync reads every message in your channels. Slack limits how fast that can go, so a large workspace can take hours. Yew Search waits when Slack asks it to.

## What It Indexes

- Messages in the channels you're in, with their replies. A message and its replies are one result, so an answer is found together with its question.
- The text of attachments that bots post, and the names of shared files. The files themselves aren't read.
- Messages that Slack writes itself, such as "Ada joined the channel", are left out.
- The person who started a thread and everyone who replied are searchable as people, so `from:` and `with:` filters find them.

Clicking a result opens the message in Slack.

## Choosing Channels

Leave **Channels** empty to index every channel you're in. Channels you join later are added on the next sync, and the messages of channels you leave are removed.

To index only some, list their names with commas between them, such as `general, support`.

Direct messages are off by default. Turn on **Include direct messages** to add them, whatever the Channels field says. Everyone you share this integration with can find every message it indexed, including private channels and direct messages.

## How Up to Date It Is

Slack can't tell an app what changed, only what was sent. So each sync reads the last 30 days of every channel again, which picks up new replies, edits and deletions. Once a week it reads everything, which picks up changes to older messages.

An edit to a reply only shows up when something else in its thread changes. Click **Resync** on the integration's page to read everything again.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The token was revoked, for example because the app was removed. Install the app again and paste the new token.

**The error says "missing_scope".** The app was created without one of the scopes above. Add it under **OAuth & Permissions**, reinstall the app, and paste the new token.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
