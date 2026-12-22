---
title: Jira
sidebar_label: Jira
---

# Jira

Indexes the issues in your Jira projects, with their comments.

**Objective:** make your Jira issues searchable in Yew Search.

**Done when:** your issues show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

This works with Atlassian Cloud, at an address like `https://your-company.atlassian.net`. Jira and Confluence that you run on your own servers (Data Center) aren't supported yet.

You need an API token:

1. Open [id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens) and click **Create API token**.
2. Name it, such as "Yew Search", choose when it expires, and copy it. Atlassian only shows it once.

The token can do what you can, but Yew Search only reads. It sees the projects and issues you can see.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Jira**.
2. Optionally, enter a **Name**.
3. Enter the **Site URL**, your **Email** and the **API Token**.
4. Optionally, list the project keys, such as `APP, OPS` to index in **Projects**.
5. Click **Add Integration**.

The first sync starts in the background.

| Field | Default | What it does |
|---|---|---|
| Site URL | (required) | Your Atlassian address, such as `https://your-company.atlassian.net` |
| Email | (required) | The email address you sign in with |
| API Token | (required) | The token from the step above |
| Projects | (all) | Comma-separated project keys. Leave it empty for every project you can see. |

## What It Indexes

- Every issue's summary, description and comments, as plain text.
- The reporter, the assignee, everyone who commented and the labels. The issue key, such as `APP-12`, is searchable too.
- The status is shown with the result, but you can't search for it.
- Attachments aren't read.

Clicking a result opens the issue in Jira.

After the first sync, only issues that changed are read. Deleted issues, and issues moved to another project, are removed within a week. A project you take off the list is removed on the next sync.

Everyone you share this integration with can find every issue it indexed.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The API token expired or was revoked. Create a new one and update the integration's settings.

**The error says "answered 401" right away.** Check the email address. It has to be the one you sign in to Atlassian with, and the token has to be yours.

**The error says "has no project".** The key in **Projects** is misspelled, or you can't see that project. Keys are the letters before the number, such as `APP` in `APP-12`.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
