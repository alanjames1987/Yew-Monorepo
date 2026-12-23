---
title: Mattermost
sidebar_label: Mattermost
---

# Mattermost

Indexes the messages in your Mattermost channels, with their replies.

**Objective:** make your Mattermost conversations searchable in Yew Search.

**Done when:** messages from your channels show up in search results.

## Before You Start

You need a personal access token. Mattermost turns them off by default:

1. A system admin opens **System Console > Integrations > Integration Management** and turns on **Enable Personal Access Tokens**.
2. If you aren't an admin yourself, they also open **System Console > User Management > Users**, choose your account, and allow you to create tokens under **Manage Roles**.
3. You open **Profile > Security > Personal Access Tokens**, click **Create Token**, and copy the **Access Token**. Mattermost only shows it once.

The server must be reachable from the machine Yew Search runs on.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Mattermost**.
2. Optionally, enter a **Name**.
3. Enter the **Server URL**, such as `https://mattermost.example.com`, and the **Access Token**.
4. Click **Add Integration**.

The first sync reads every message in your channels, so a busy server can take a while. After that, each sync reads only what was sent, edited or deleted since the last one.

## What It Indexes

- Messages in the channels you're in, with their replies. A message and its replies are one result, so an answer is found together with its question.
- The text of attachments that bots post, and the names of shared files. The files themselves aren't read.
- Messages that Mattermost writes itself, such as "Ada joined the channel", are left out.
- The person who started a thread and everyone who replied are searchable as people, so `from:` and `with:` filters find them.

Clicking a result opens the message in Mattermost.

## Choosing Channels

Leave **Channels** empty to index every channel you're in. Channels you join later are added on the next sync, and the messages of channels you leave are removed.

To index only some, list their names with commas between them, such as `general, support`. A channel's name as shown (`Town Square`) and the name in its address (`town-square`) both work.

Direct messages are off by default. Turn on **Include direct messages** to add them, whatever the Channels field says. Everyone you share this integration with can find every message it indexed, including private channels and direct messages.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The token was revoked, or your account was deactivated. Create a new token and update the integration's settings.

**Adding it fails.** Check the address, including `http` or `https`. If both run in Docker, `localhost` means Yew Search's own container, so use the server's name or IP address.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
