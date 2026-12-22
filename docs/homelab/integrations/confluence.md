---
title: Confluence
sidebar_label: Confluence
---

# Confluence

Indexes the pages and blog posts in your Confluence spaces.

**Objective:** make your Confluence pages searchable in Yew Search.

**Done when:** your pages show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

This works with Atlassian Cloud, at an address like `https://your-company.atlassian.net`. Jira and Confluence that you run on your own servers (Data Center) aren't supported yet.

You need an API token:

1. Open [id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens) and click **Create API token**.
2. Name it, such as "Yew Search", choose when it expires, and copy it. Atlassian only shows it once.

The token can do what you can, but Yew Search only reads. It sees the spaces and pages you can see.

Your **Site URL** is the start of the address you see when you open Confluence, such as `https://your-company.atlassian.net`.

To find a space's key, open the space. The key is the part of the address after `/wiki/spaces/`. In `https://your-company.atlassian.net/wiki/spaces/ENG/overview` it's `ENG`. A personal space's key starts with `~`, such as `~5570…`.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Confluence**.
2. Optionally, enter a **Name**.
3. Enter the **Site URL**, your **Email** and the **API Token**.
4. Optionally, list the space keys, such as `ENG, HR` to index in **Spaces**.
5. Click **Add Integration**.

The first sync starts in the background.

| Field | Default | What it does |
|---|---|---|
| Site URL | (required) | Your Atlassian address, such as `https://your-company.atlassian.net` |
| Email | (required) | The email address you sign in with |
| API Token | (required) | The token from the step above |
| Spaces | (all) | Comma-separated space keys. Leave it empty for every space you can see, except personal spaces. To include a personal space, list its key. |

## What It Indexes

- The title and text of every page and blog post, including tables and code blocks.
- Who created it and who last edited it. The space's name is searchable too.
- Comments, attachments and archived pages aren't read.

Clicking a result opens the page in Confluence.

Each sync reads only pages that were edited. Deleted pages are removed on the next sync, and so are the pages of a space you take off the list.

Everyone you share this integration with can find every page it indexed.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The API token expired or was revoked. Create a new one and update the integration's settings.

**The error says "answered 401" right away.** Check the email address. It has to be the one you sign in to Atlassian with, and the token has to be yours.

**The error says "has no space".** The key in **Spaces** is misspelled, or you can't see that space. A space's key is in its address, after `/spaces/`.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
