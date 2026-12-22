---
title: Notion
sidebar_label: Notion
---

# Notion

Indexes the Notion pages and database entries you share with Yew Search.

**Objective:** make your Notion pages searchable in Yew Search.

**Done when:** your pages show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

Notion lets an app read only the pages you share with it. You create a small "internal integration" for that:

1. Open [notion.so/profile/integrations](https://www.notion.so/profile/integrations) and click **New integration**.
2. Name it, such as "Yew Search", choose your workspace, and keep the type **Internal**. You need to be a workspace owner to do this.
3. Under **Capabilities**, keep only **Read content**, and click **Save**.
4. Copy the **Internal Integration Secret**.
5. Share pages with it: open a page, click **•••**, then **Connections**, and add the integration. Pages below it, and the entries of databases on it, are shared too. Sharing a few top-level pages usually covers everything.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Notion**.
2. Optionally, enter a **Name**.
3. Paste the **Internal Integration Secret**.
4. Click **Add Integration**.

The first sync starts in the background. Notion allows about three requests a second, so a large workspace takes a while.

## What It Indexes

- Every page you shared, and the pages under it, each as its own result.
- Database entries, with their fields as text, such as `Status: In progress`.
- Headings, lists, to-dos, toggles, tables, callouts, quotes and code. Images, files and embeds aren't read.

Clicking a result opens the page in Notion.

Each sync reads only pages that were edited. Pages you delete, move to the trash or stop sharing are removed on the next sync.

Everyone you share this integration with can find every page it indexed.

## Troubleshooting

**A page doesn't show up.** It isn't shared with the integration. Add the connection to the page, or to a page above it.

**The integration shows ⚠ Needs re-auth.** The secret was replaced, or the integration was removed. Copy the new secret and update the integration's settings.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
