---
title: First-Time Setup
sidebar_label: First-Time Setup
---

# First-Time Setup

**Objective:** create your account and run your first search.

**Done when:** you're logged in and see the Yew Search search page.

## 1. Create Your First User

On a new install, opening `http://localhost:3000` takes you to **Create Your First User**. This page only appears while the install has no users at all.

{/* Screenshot: the "Create Your First User" page. */}

Fill in:

- **Name (optional)**
- **Email**: you log in with this.
- **Password**: at least 8 characters.
- **Confirm Password**

Click **Create First User**. Yew Search shows "User created. Please log in." and takes you to the login page. It doesn't log you in on its own.

If you see "Initial setup is already complete. Please log in.", a user already exists. Log in with that account.

## 2. Log In

Log in with the email and password you chose. Yew Search opens the **Search** page.

{/* Screenshot: the empty search page with the sidebar. */}

## 3. Follow the Welcome Tour

The first time you log in, a short tour opens with **Welcome to Yew Search**. It has two steps:

1. **Connect your first source**: opens **Browse Integrations**.
2. **Enable semantic search**: opens **Embedding Configs**.

{/* Screenshot: the "Welcome to Yew Search" card. */}

Click **Let's Go** to follow it, or **Skip for Now** to close it. Either way, the tour doesn't open again on your next login.

## 4. Connect Your Data

Search has nothing to find until you connect at least one integration. Go to [Browse Integrations](/homelab/integrations/browse-integrations) and add one. A website (with the [web crawler](/homelab/add-ons/web-crawler)) or an FTP server needs the least setup. Gmail and Google Calendar need a Google Cloud project first, see [Gmail](/homelab/integrations/gmail) or [Google Calendar](/homelab/integrations/google-calendar).

Once the first sync runs, try a search. Results come from keyword matching until you add an [embedding config](/homelab/configs/embedding-configs), attach it to the integration, and select it on the search page (or set it as your search default in [Settings](/homelab/account/settings)).

:::tip Create the embedding config first
If you create an embedding config with [Always Apply](/homelab/configs/embedding-configs#always-apply) turned on before adding integrations, every integration you add gets it automatically, with no attaching by hand.
:::

## The Sidebar

Every page in Yew Search is in the sidebar, grouped the same way as these docs:

| Group | Pages |
|---|---|
| Search | [Search](/homelab/search), [Search History](/homelab/search/search-history) |
| Configs | [Embedding](/homelab/configs/embedding-configs), [Summary](/homelab/configs/summary-configs), [Agent](/homelab/configs/agent-configs), [Rerank](/homelab/configs/rerank-configs), [Citation](/homelab/configs/citation-configs) |
| Integrations | [Browse Integrations](/homelab/integrations/browse-integrations), [My Integrations](/homelab/integrations/my-integrations), [Tasks](/homelab/integrations/tasks) |
| Admin | [Users](/homelab/admin/users) |
| Account | [Settings](/homelab/account/settings), [Profile](/homelab/account/profile), [Sessions](/homelab/account/sessions), [API Keys](/homelab/account/api-keys), [OAuth Tokens](/homelab/account/oauth-tokens) |

At the bottom of the sidebar, **Stuck? Ask about Yew Search** opens [answers.yewsearch.com](https://answers.yewsearch.com) in a new tab, **Dark Mode** / **Light Mode** switches the theme and **Logout** ends your session. The button at the top collapses the sidebar to icons.
