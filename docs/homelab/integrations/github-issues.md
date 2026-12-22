---
title: GitHub Issues
sidebar_label: GitHub Issues
---

# GitHub Issues

Indexes the issues in your GitHub repositories, with their comments.

**Objective:** make your GitHub issues searchable in Yew Search.

**Done when:** your issues show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

You need a fine-grained personal access token:

1. Open [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new). It's also under **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
2. Name it, such as "Yew Search", and choose when it expires. Yew Search stops syncing when it does, so pick the longest that suits you.
3. Under **Repository access**, choose **Only select repositories** and pick the ones to index, or choose **All repositories**.
4. Under **Permissions > Repository permissions**, set **Issues** to **Read-only**. **Metadata** is added automatically.
5. Click **Generate token** and copy it. GitHub only shows it once.

Fine-grained tokens cover one account or organization. To index repositories from several, add the integration once for each.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **GitHub Issues**.
2. Optionally, enter a **Name**.
3. Fill in the fields below, then click **Add Integration**.

The first sync starts in the background. A large repository can take a while, because the comments of each issue are read separately.

| Field | Default | What it does |
|---|---|---|
| Access Token | (required) | The token from the step above |
| Repositories | (all) | Comma-separated `owner/repository` names. Leave it empty for every repository the token can see. Public repositories that aren't yours work too. |
| GitHub Enterprise Server URL | (github.com) | Only for your own GitHub Enterprise Server |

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

**The first sync pauses.** GitHub allows 5,000 requests an hour. Yew Search waits for the limit to reset and carries on.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
