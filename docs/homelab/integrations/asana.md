---
title: Asana
sidebar_label: Asana
---

# Asana

Indexes the tasks in your Asana projects, with their comments.

**Objective:** make your Asana tasks searchable in Yew Search.

**Done when:** your tasks show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

Create a personal access token. It can see what your account can see.

1. In Asana, click your profile photo, then **My settings > Apps > Manage developer apps**.
2. Click **Create new token**, name it, such as "Yew Search", and copy it.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Asana**.
2. Optionally, enter a **Name**.
3. Paste the **Personal Access Token**.
4. Optionally, list **Projects** by name, separated by commas. Leave it empty for every project you can see, in every workspace. Archived projects are left out.
5. Click **Add Integration**.

## What It Indexes

- Every task's name, description and comments, as plain text. Events such as "completed this task" aren't indexed.
- The creator, the assignee, everyone who commented, whether it's completed, its tags and its project's name.
- Attachments and subtasks aren't read.

Clicking a result opens the task in Asana.

After the first sync, only tasks that changed are read. Deleted tasks, and tasks moved to another project, are removed within a week. A project you take off the list is removed on the next sync.

Everyone you share this integration with can find every task it indexed.

## Troubleshooting

**The sync fails with "Asana has no project".** A name in **Projects** doesn't match a project you can see. Check its spelling, or that it isn't archived.

**The integration shows ⚠ Needs re-auth.** The token was deleted. Create a new one and update the integration's settings.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
