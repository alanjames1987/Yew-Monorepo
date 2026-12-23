---
title: Microsoft Outlook
sidebar_label: Microsoft Outlook
---

# Microsoft Outlook

Indexes your email in Outlook and Microsoft 365. You connect it by signing in with Microsoft.

**Objective:** connect a Microsoft Outlook mailbox to Yew Search.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your email shows up in search.

Yew Search asks Microsoft for read-only access to your mail. It can't send, change or delete anything.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

Decide the address of your backend, because Microsoft needs it now and only accepts an `https` address or `localhost`:

- **Using Yew Search only on the machine it runs on:** the default `http://localhost:8443` works.
- **Using Yew Search from other devices:** put the backend behind HTTPS first, and set `BACKEND_URL` and `OAUTH_REDIRECT_BASE_URL` in `docker-compose.yaml` to that address. A plain LAN address such as `http://192.168.1.50:8443` doesn't work. See [Reaching Yew Search From Another Machine](/homelab/installation/docker#reaching-yew-search-from-another-machine).

In the steps below, `<BACKEND_URL>` means that value.

## 1. Register an App in Microsoft Entra

:::info Personal Accounts Need a Directory First
Microsoft only lets you register an app inside a directory (a tenant). A work or school account already has one. A personal account, such as outlook.com or hotmail.com, doesn't: Microsoft says "The ability to create applications outside of a directory has been deprecated." Sign up for a free [Azure account](https://azure.microsoft.com/free) with your personal account first, which gives you a directory to register the app in. Then, in step 3, choose **Accounts in any organizational directory and personal Microsoft accounts**, so your personal mailbox can sign in, and leave the tenant ID empty in Yew Search.
:::

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com/) and go to **Identity > Applications > App registrations**. Click **New registration**.
2. Name it, such as "Yew Search".
3. Under **Supported account types**, keep **Accounts in this organizational directory only** for a work or school mailbox. For a personal mailbox, choose **Accounts in any organizational directory and personal Microsoft accounts**.
4. Under **Redirect URI**, choose **Web** and enter:

   ```
   <BACKEND_URL>/v1/user-integration/oauth/outlook/callback
   ```

5. Click **Register**. On the app's **Overview**, copy the **Application (client) ID** and the **Directory (tenant) ID**.
6. Open **Certificates & secrets**, click **New client secret**, and copy its **Value**. It's shown only once, and it expires: note the date, because the integration stops syncing when it does.
7. Open **API permissions**, click **Add a permission > Microsoft Graph > Delegated permissions**, and add **Mail.Read**. **User.Read** is there already, and **offline_access** is asked for when you sign in.

If your organization requires an admin to approve apps, ask one to click **Grant admin consent** on the same page.

## 2. Configure Microsoft Outlook in Yew Search

1. In Yew Search, open **Browse Integrations**.
2. Next to **Microsoft Outlook**, click **Configure Integration**.
3. Paste the **Application (Client) ID**, the **Client Secret** and the **Directory (Tenant) ID**, then click **Save Configuration**.

The tenant ID can stay empty only when the app was registered for accounts in any organization or personal accounts.

## 3. Connect Your Mailbox

1. Click **Add Integration** next to Microsoft Outlook.
2. Optionally, enter a **Name**, then click **Connect to Microsoft Outlook**. Microsoft's sign-in opens in a new tab.
3. Sign in and click **Accept**.

Microsoft sends you back to Yew Search, which opens the new integration's page and starts the first sync.

## What It Indexes

- Every message in every folder, with its subject, text, sender and recipients. Deleted Items, Junk Email, Drafts and Outbox are skipped.
- Attachments aren't read.

Clicking a result opens the message in Outlook on the web.

After the first sync, Yew Search asks Microsoft only for what changed. Messages you delete are removed on the next sync, and a message you move is found in its new folder.

Everyone you share this integration with can find every message it indexed.

## Troubleshooting

**Microsoft says the redirect URI doesn't match.** The address added in step 1 doesn't match `<BACKEND_URL>` exactly, including `http` or `https` and the port.

**Microsoft says the app isn't found in the directory, or to use a tenant-specific endpoint.** The tenant ID is missing or wrong. Copy it from the app's **Overview** and reconfigure.

**The integration shows ⚠ Needs re-auth.** The client secret expired, or access was revoked. Create a new secret, reconfigure, and click **Connect to Microsoft Outlook** again.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
