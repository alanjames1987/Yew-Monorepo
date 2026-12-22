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

1. Open the developer console at [app.asana.com/0/my-apps](https://app.asana.com/0/my-apps). You can also get there from your profile photo at the top right: **My settings > Apps > Manage developer apps**.
2. Under **Personal access tokens**, click **Create new token**.
3. Name it, such as "Yew Search", agree to the API terms, and click **Create token**.
4. Copy the token. Asana only shows it once.

Asana's free Personal plan is enough. Yew Search only reads tasks, projects and comments, which every plan has.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Asana**.
2. Optionally, enter a **Name**.
3. Paste the **Personal Access Token**.
4. Optionally, list **Projects** by name, separated by commas. Leave it empty for every project you can see, in every workspace. Archived projects are left out.
5. Click **Add Integration**.

## What It Indexes

- Every task's name, description and comments, as plain text. Events such as "completed this task" aren't indexed.
- The creator, the assignee, everyone who commented, its tags and its project's name.
- Whether it's completed is shown with the result, but you can't search for it.
- Attachments and subtasks aren't read.

Clicking a result opens the task in Asana.

After the first sync, only tasks that changed are read. Deleted tasks, and tasks moved to another project, are removed within a week. A project you take off the list is removed on the next sync.

Everyone you share this integration with can find every task it indexed.

## Troubleshooting

**The sync fails with "Asana has no project".** A name in **Projects** doesn't match a project you can see. Check its spelling, or that it isn't archived.

**The integration shows ⚠ Needs re-auth.** The token was deleted. Create a new one and update the integration's settings.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
