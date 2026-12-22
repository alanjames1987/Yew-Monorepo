---
title: GitLab Issues
sidebar_label: GitLab Issues
---

# GitLab Issues

Indexes the issues in your GitLab projects, with their comments. It works with gitlab.com and your own GitLab server.

**Objective:** make your GitLab issues searchable in Yew Search.

**Done when:** your issues show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

You need a personal access token:

1. Open [gitlab.com/-/user_settings/personal_access_tokens](https://gitlab.com/-/user_settings/personal_access_tokens). On your own GitLab server, it's the same path after your server's address. You can also get there from your picture: **Edit profile > Access tokens**.
2. Click **Add new token** and name it, such as "Yew Search".
3. Choose an expiry date. On gitlab.com it can be at most a year away, and Yew Search stops syncing when it expires.
4. Select only the **read_api** scope. It can only read.
5. Create the token and copy it. GitLab only shows it once.

Issues must be turned on in the projects you index. If a project's sidebar has no **Plan > Issues**, a maintainer can turn it on under **Settings > General > Visibility, project features, permissions > Issues**.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **GitLab Issues**.
2. Optionally, enter a **Name**.
3. Fill in the fields below, then click **Add Integration**.

The first sync starts in the background. A large project can take a while, because the comments of each issue are read separately.

| Field | Default | What it does |
|---|---|---|
| Access Token | (required) | The token from the step above |
| Projects | (all) | Comma-separated project paths, such as `my-group/my-project`. Leave it empty for every project you're a member of. |
| Server URL | `https://gitlab.com` | Only for your own GitLab server |

## What It Indexes

- Open and closed issues, with their title, description and comments. Merge requests aren't indexed.
- The author, the assignees, everyone who commented, and the labels are searchable too. So is the issue's reference, such as `owner/app#12`.
- Images and other attachments aren't read.

Clicking a result opens the issue.

After the first sync, only new and changed issues are read. Deleted issues are removed from search within a week, because the only way to notice them is to list every issue again. A project that's deleted, or that you take off the list, is removed on the next sync.

Everyone you share this integration with can find every issue it indexed, including ones from private projects.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The access token expired or was revoked. Create a new one and update the integration's settings.

**The error says "answered 404".** One of the names in the list is misspelled, or the token can't see it.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
