---
title: First-Time Setup
sidebar_label: First-Time Setup
---

import DocVideo from '@site/src/components/DocVideo';

# First-Time Setup

**Objective:** create your account and organization, and run your first search.

**Done when:** you're logged in and see the Yew Search search page.

<DocVideo src="/video/first-time-setup.mp4" title="Creating the first user, naming the organization and following the welcome tour" />

## 1. Create Your First User

On a new install, opening `http://localhost:3000` takes you to **Create Your First User** (step 1 of 2). This page only appears while the install has no users at all.

Fill in:

- **Name (optional)**
- **Email**: you log in with this.
- **Password**: at least 8 characters.
- **Confirm Password**

Click **Create First User**. Yew Search creates the account, logs you in, and moves on to step 2.

If you see "Initial setup is already complete. Please log in.", a user already exists. Log in with that account.

## 2. Name Your Organization

Enter an **Organization name**, such as your household or company, and click **Create Organization**. You own the organization, so you can do everything in it, and everyone you add later joins it. Yew Search shows "Setup complete." and opens the **Search** page.

If you stopped after step 1, Yew Search asks you to log in, then brings you back to name the organization.

## 3. Follow the Welcome Tour

The first time you open the app, a short tour opens with **Welcome to Yew Search**. It has two steps:

1. **Connect your first source**: opens **Browse Integrations**.
2. **Enable semantic search**: opens **Embedding Configs**.

Click **Let's Go** to follow it, or **Skip for Now** to close it. Either way, the tour doesn't open again on your next login.

## 4. Connect Your Data

Search has nothing to find until you connect at least one integration. Go to [Browse Integrations](/homelab/integrations/browse-integrations) and add one. A website (with the [web crawler](/homelab/add-ons/web-crawler)) or an FTP server needs the least setup. Gmail and Google Calendar need a Google Cloud project first, see [Gmail](/homelab/integrations/gmail) or [Google Calendar](/homelab/integrations/google-calendar).

Once the first sync runs, try a search. Results come from keyword matching until you add an [embedding config](/homelab/configs/embedding-configs), attach it to the integration, and select it on the search page (or set it as your search default in [Settings](/homelab/account/settings)).

:::tip Create the embedding config first
If you create an embedding config with [Always Apply](/homelab/configs/embedding-configs#always-apply) turned on before adding integrations, every integration anyone in your organization adds gets it automatically, with no attaching by hand.
:::

## The Sidebar

Every page in Yew Search is in the sidebar, grouped the same way as these docs:

| Group | Pages |
|---|---|
| Search | [Search](/homelab/search), [Search History](/homelab/search/search-history) |
| Configs | [Embedding](/homelab/configs/embedding-configs), [Summary](/homelab/configs/summary-configs), [Agent](/homelab/configs/agent-configs), [Rerank](/homelab/configs/rerank-configs), [Citation](/homelab/configs/citation-configs) |
| Integrations | [Browse Integrations](/homelab/integrations/browse-integrations), [My Integrations](/homelab/integrations/my-integrations), [Tasks](/homelab/integrations/tasks) |
| Admin | [Users](/homelab/admin/users), [Organizations](/homelab/admin/organizations), [Teams](/homelab/admin/teams) |
| Account | [Settings](/homelab/account/settings), [Profile](/homelab/account/profile), [Sessions](/homelab/account/sessions), [API Keys](/homelab/account/api-keys), [OAuth Tokens](/homelab/account/oauth-tokens) |

At the bottom of the sidebar, **Stuck? Ask about Yew Search** opens [answers.yewsearch.com](https://answers.yewsearch.com) in a new tab, **Dark Mode** / **Light Mode** switches the theme and **Logout** ends your session. The button at the top collapses the sidebar to icons.
