---
title: Microsoft Teams
sidebar_label: Microsoft Teams
---

# Microsoft Teams

Indexes the conversations in your Teams channels and your chats. You connect it by signing in with Microsoft.

**Objective:** make your Teams conversations searchable in Yew Search.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your messages show up in search.

Yew Search asks Microsoft for read-only access to your teams and chats. It can't post, change or delete anything.

:::info Work or School Accounts Only
Microsoft Teams needs a work or school account on Microsoft 365, such as `you@your-company.com` or `you@your-company.onmicrosoft.com`. Teams for personal use, at teams.live.com with an outlook.com or hotmail.com account, can't be read by apps, so Yew Search can't index it.
:::

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

:::tip Already set up Microsoft Outlook?
You can reuse its app: add the Teams permissions from [step 1](#1-register-an-app-in-microsoft-entra) and the Microsoft Teams redirect URI to the same app, then continue from [step 2](#2-configure-microsoft-teams-in-yew-search) with the same IDs and secret.
:::

## Before You Start

Decide the address of your backend, because Microsoft needs it now and only accepts an `https` address or `localhost`:

- **Using Yew Search only on the machine it runs on:** the default `http://localhost:8443` works.
- **Using Yew Search from other devices:** put the backend behind HTTPS first, and set `BACKEND_URL` and `OAUTH_REDIRECT_BASE_URL` in `docker-compose.yaml` to that address. A plain LAN address such as `http://192.168.1.50:8443` doesn't work. See [Reaching Yew Search From Another Machine](/homelab/installation/docker#reaching-yew-search-from-another-machine).

In the steps below, `<BACKEND_URL>` means that value.

## 1. Register an App in Microsoft Entra

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com/) and go to **Identity > Applications > App registrations**. Click **New registration**.
2. Name it, such as "Yew Search".
3. Under **Supported account types**, keep **Accounts in this organizational directory only**.
4. Under **Redirect URI**, choose **Web** and enter:

   ```
   <BACKEND_URL>/v1/user-integration/oauth/microsoft-teams/callback
   ```

5. Click **Register**. On the app's **Overview**, copy the **Application (client) ID** and the **Directory (tenant) ID**.
6. Open **Certificates & secrets**, click **New client secret**, and copy its **Value**. It's shown only once, and it expires: note the date, because the integration stops syncing when it does.
7. Open **API permissions**, click **Add a permission > Microsoft Graph > Delegated permissions**, and add **Team.ReadBasic.All**, **Channel.ReadBasic.All**, **ChannelMessage.Read.All** and **Chat.Read**. **User.Read** is there already, and **offline_access** is asked for when you sign in.
8. **ChannelMessage.Read.All** needs an admin's approval: an admin clicks **Grant admin consent** on the same page.

## 2. Configure Microsoft Teams in Yew Search

1. In Yew Search, open **Browse Integrations**.
2. Next to **Microsoft Teams**, click **Configure Integration**.
3. Paste the **Application (Client) ID**, the **Client Secret** and the **Directory (Tenant) ID**, then click **Save Configuration**.

Enter the tenant ID: Teams is always in your organization's directory.

## 3. Connect Your Account

1. Click **Add Integration** next to Microsoft Teams.
2. Optionally, enter a **Name**, then click **Connect to Microsoft Teams**. Microsoft's sign-in opens in a new tab.
3. Sign in and click **Accept**.

Microsoft sends you back to Yew Search, which opens the new integration's page and starts the first sync.

## What It Indexes

- Every channel conversation in the teams you're in: a post and its replies are one result.
- Your chats, one result for each day of each chat.
- Text only. Files, images and system messages, such as someone joining, aren't indexed. Neither are deleted messages.

Clicking a result opens the conversation or the chat in Teams.

Each sync reads only conversations that changed since the last one. Deleted messages are removed, and so are channels and chats you leave. Once a week, every conversation is read again, to catch anything a quick sync can miss.

Everyone you share this integration with can find every conversation it indexed, your chats included.

## Troubleshooting

**Microsoft asks for an admin's approval.** **ChannelMessage.Read.All** always needs one. Ask an admin to grant consent for the app.

**The integration shows ⚠ Needs re-auth.** The client secret expired, or access was revoked. Create a new secret, reconfigure, and click **Connect to Microsoft Teams** again.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
