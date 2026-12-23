---
title: Zendesk
sidebar_label: Zendesk
---

# Zendesk

Indexes the tickets in Zendesk Support, with their comments.

**Objective:** make your Zendesk tickets searchable in Yew Search.

**Done when:** your tickets show up in search results.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

You need a Zendesk admin. Only admins can list every ticket, including archived ones, which are tickets closed for over 120 days.

Yew Search signs in with an OAuth client that the admin creates in Zendesk. Zendesk is ending API tokens on April 30, 2027, so Yew Search doesn't use them.

1. In Zendesk, open **Admin Center > Apps and integrations > APIs > OAuth clients**.
2. Click **Add OAuth client**.
3. Enter a **Name**, such as "Yew Search", and set **Client kind** to **Confidential**.
4. If Zendesk asks for a **Redirect URL**, enter your Yew Search address. Yew Search doesn't use it.
5. Click **Save**, then copy the **Secret**. Zendesk shows it only once. The **Identifier** is the client ID.

The client acts as the admin who created it. Yew Search only reads with it.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Zendesk**.
2. Optionally, enter a **Name**.
3. Enter the **Zendesk URL**, such as `https://your-company.zendesk.com`.
4. Enter the OAuth client's **Identifier** as the **Client ID** and paste its **Secret** as the **Client Secret**.
5. Click **Add Integration**.

The first sync can take a while: Zendesk lets an app list tickets only 10 times a minute, 1,000 tickets at a time. Yew Search waits when Zendesk asks it to.

## What It Indexes

- Every ticket's subject, description and comments, including internal notes. The ticket number, such as `#41`, is searchable too.
- The requester, the assignee, everyone who commented and the tags.
- The status is shown with the result, but you can't search for it.
- Attachments aren't read.

Clicking a result opens the ticket in Zendesk.

After the first sync, only tickets that changed are read. Deleted tickets are removed at the next sync.

Everyone you share this integration with can find every ticket it indexed, internal notes included.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** The Client ID or Secret is wrong, or the OAuth client was deleted. Check them, or create a new client, and update the integration's settings.

**The sync fails with 403.** The OAuth client was created by someone who isn't an admin. Create it as an admin.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
