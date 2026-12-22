---
title: Forgejo Issues
sidebar_label: Forgejo Issues
---

# Forgejo Issues

Indexes the issues in your Forgejo repositories, with their comments, on your own Forgejo server or on a hosted one such as [Codeberg](https://codeberg.org). Forgejo is a fork of Gitea and serves the same API, so this works the same way as [Gitea Issues](/homelab/integrations/gitea-issues).

**Objective:** make your Forgejo issues searchable in Yew Search.

**Done when:** your issues show up in search results.

## Before You Start

You need an access token. In Forgejo, open **Settings > Applications**, and generate a token with **Read** access to **issue**, **repository** and **user**.

The server must be reachable from the machine Yew Search runs on.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Forgejo Issues**.
2. Optionally, enter a **Name**.
3. Fill in the fields below, then click **Add Integration**.

The first sync starts in the background. A large repository can take a while, because the comments of each issue are read separately.

| Field | Default | What it does |
|---|---|---|
| Server URL | (required) | The server's address, such as `https://forgejo.example.com`, or `https://codeberg.org` |
| Access Token | (required) | The token from the step above |
| Repositories | (all) | Comma-separated `owner/repository` names. Leave it empty for every repository you can access. |

## What It Indexes

- Open and closed issues, with their title, description and comments. Pull requests aren't indexed.
- The author, the assignees, everyone who commented, and the labels are searchable too. So is the issue's reference, such as `owner/app#12`.
- Images and other attachments aren't read.

Clicking a result opens the issue.

After the first sync, only new and changed issues are read. Deleted issues are removed from search within a week, because the only way to notice them is to list every issue again. A repository that's deleted, or that you take off the list, is removed on the next sync.

Everyone you share this integration with can find every issue it indexed, including ones from private repositories.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The access token expired or was revoked. Create a new one and update the integration's settings.

**The error says "answered 404".** One of the names in the list is misspelled, or the token can't see it.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
