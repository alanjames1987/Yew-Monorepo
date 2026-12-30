---
title: First-Time Setup
sidebar_label: First-Time Setup
---

import DocVideo from '@site/src/components/DocVideo';

# First-Time Setup

**Objective:** create your account and organization, and run your first search.

**Done when:** you're logged in and see the Canknowpy search page.

<DocVideo src="/video/first-time-setup.mp4" title="Creating the first user, naming the organization and following the welcome tour" />

## 1. Sign Up

On a new install, opening `http://localhost:3000` takes you to **Sign Up**. The first account on the server can always sign up; after that, people join by [invitation](/homelab/admin/users#inviting-someone) unless you [turn sign-up on](/homelab/installation/docker#letting-people-sign-up).

Fill in:

- **Name** (optional)
- **Email**: you log in with this.
- **Password**: at least 8 characters.
- **Confirm Password**
- **Organization Name**: your household or company, for example.

Click **Sign Up**. Canknowpy creates your account and the organization in one step, logs you in, and opens the **Search** page. You own the organization, so you can do everything in it, and it's the install's default organization. People you invite join it once they accept.

If Canknowpy says sign-up is closed, an account already exists. Log in with that account.

## 2. Invite the Others

Anyone else, family or colleagues, joins by invitation: see [Inviting Someone](/homelab/admin/users#inviting-someone). Each person gets an organization of their own too, and joins yours when they accept.

## 3. Follow the Welcome Tour

The first time you open the app, a short tour opens with **Welcome to Canknowpy**. It has two steps:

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

Every page in Canknowpy is in the sidebar, grouped the same way as these docs:

| Group | Pages |
|---|---|
| Search | [Search](/homelab/search), [Search History](/homelab/search/search-history) |
| Configs | [Embedding](/homelab/configs/embedding-configs), [Summary](/homelab/configs/summary-configs), [Agent](/homelab/configs/agent-configs), [Rerank](/homelab/configs/rerank-configs), [Citation](/homelab/configs/citation-configs) |
| Integrations | [Browse Integrations](/homelab/integrations/browse-integrations), [My Integrations](/homelab/integrations/my-integrations), [Tasks](/homelab/integrations/tasks) |
| Admin | [Users](/homelab/admin/users), [Organizations](/homelab/admin/organizations), [Teams](/homelab/admin/teams) |
| Account | [Settings](/homelab/account/settings), [Profile](/homelab/account/profile), [Sessions](/homelab/account/sessions), [API Keys](/homelab/account/api-keys), [OAuth Tokens](/homelab/account/oauth-tokens) |

At the bottom of the sidebar, **Stuck? Ask about Canknowpy** opens [answers.canknowpy.com](https://answers.canknowpy.com) in a new tab, **Dark Mode** / **Light Mode** switches the theme and **Logout** ends your session. The button at the top collapses the sidebar to icons.
