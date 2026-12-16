---
title: Trello
sidebar_label: Trello
---

# Trello

Indexes the cards on your Trello boards. Yew Search only reads from Trello.

**Objective:** connect your Trello boards to Yew Search.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your cards show up in search.

## Why This Needs Setup

Trello lets other apps read your boards with an **API key** and a **token**. The API key identifies the app, and you get one by creating a Power-Up, which is Trello's name for an app. The token is your permission for that app to read your account. Yew Search doesn't ship a shared key, so you create your own. It's free and takes a few minutes.

## Before You Start

You need a Trello account that can see the boards you want indexed, and a Trello Workspace to put the Power-Up in. Every Trello account has one.

## 1. Create a Power-Up

1. Sign in to Trello and go to [trello.com/power-ups/admin](https://trello.com/power-ups/admin).
2. Click **New**.
3. Enter a name, such as "Yew Search", and choose your Workspace.
4. Fill in your email and the other contact fields Trello asks for. Leave **Iframe connector URL** empty: Yew Search doesn't need one.
5. Click **Create**.

{/* Screenshot: the new Power-Up form. */}

## 2. Generate the API Key

1. On your new Power-Up's page, open the **API Key** tab.
2. Click **Generate a new API Key**.
3. Copy the **API key**.

The page also shows a **Secret**. Yew Search doesn't use it, so leave it there.

{/* Screenshot: the API Key tab with a key generated. */}

## 3. Get a Token

1. On the same **API Key** tab, follow the **Token** link next to your API key.
2. Trello shows what the Power-Up is asking for. Check that it's the account you want indexed, then click **Allow**.
3. Copy the token Trello shows.

The token works until you revoke it. You can revoke it at any time from your Trello account's **Settings > Applications**, which stops Yew Search syncing.

{/* Screenshot: Trello's Allow screen. */}

## 4. Add the Integration in Yew Search

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Trello**.
2. Optionally, enter a **Name**, such as "Work boards".
3. Paste the **API Key** and the **Token**.
4. Optionally, fill in **Boards** to choose which boards to index (see below).
5. Click **Add Integration**.

The first sync starts in the background.

| Field | Default | What it does |
|---|---|---|
| API Key | (required) | The API key from step 2 |
| Token | (required) | The token from step 3 |
| Boards | (empty) | Comma-separated board names or links, such as `Projects, https://trello.com/b/eeXNaXff`. Leave it empty to index every open board you can see. |

A Trello token covers every board on your account, so use **Boards** to choose which ones Yew Search indexes.

## What It Indexes

- One result for each card. The title is the card's name. The text is its board and list, labels, due date, description, checklists, comments and the names of its attachments. Attachment files themselves aren't read.
- Card members and comment authors are searchable by name.
- Clicking a result opens the card in Trello.
- A board is read again only when Trello reports activity on it, and at least once a day.
- Archived and deleted cards are removed from search. So are the cards of boards that are closed, that you leave, or that you take out of **Boards**.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** Trello refused the API key or token, usually because the token was revoked or the Power-Up was deleted. Get a new token (step 3), then open the integration in [My Integrations](/homelab/integrations/my-integrations), click **Edit Settings**, paste the new token and click **Update Settings**.

**A board is missing.** Check that it's open (not closed) and that your account can see it. If you filled in **Boards**, check the board's name or link is in the list.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
