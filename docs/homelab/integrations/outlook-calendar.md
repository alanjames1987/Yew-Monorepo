---
title: Microsoft Outlook Calendar
sidebar_label: Microsoft Outlook Calendar
---

# Microsoft Outlook Calendar

Indexes the events on your Outlook and Microsoft 365 calendar. You connect it by signing in with Microsoft.

**Objective:** connect a Microsoft Outlook calendar to Canknowpy.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your events show up in search.

Canknowpy asks Microsoft for read-only access to your calendar. It can't add, change or delete anything.

:::note New
This integration is in early testing and should not be used in a production environment. If something doesn't work, tell us at [answers.canknowpy.com](https://answers.canknowpy.com).
:::

## Before You Start

Decide the address of your backend, because Microsoft needs it now and only accepts an `https` address or `localhost`:

- **Using Canknowpy only on the machine it runs on:** the default `http://localhost:8443` works.
- **Using Canknowpy from other devices:** put the backend behind HTTPS first, and set `BACKEND_URL` and `OAUTH_REDIRECT_BASE_URL` in `docker-compose.yaml` to that address. A plain LAN address such as `http://192.168.1.50:8443` doesn't work. See [Reaching Canknowpy From Another Machine](/homelab/installation/docker#reaching-canknowpy-from-another-machine).

In the steps below, `<BACKEND_URL>` means that value.

## 1. Register an App in Microsoft Entra

:::info Personal Accounts Need a Directory First
Microsoft only lets you register an app inside a directory (a tenant). A work or school account already has one. A personal account, such as outlook.com or hotmail.com, doesn't: Microsoft says "The ability to create applications outside of a directory has been deprecated." Sign up for a free [Azure account](https://azure.microsoft.com/free) with your personal account first, which gives you a directory to register the app in. Then, in step 3, choose **Accounts in any organizational directory and personal Microsoft accounts**, so your personal account can sign in, and leave the tenant ID empty in Canknowpy.
:::

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com/) and go to **Identity > Applications > App registrations**. Click **New registration**.
2. Name it, such as "Canknowpy".
3. Under **Supported account types**, keep **Accounts in this organizational directory only** for a work or school account. For a personal account, choose **Accounts in any organizational directory and personal Microsoft accounts**.
4. Under **Redirect URI**, choose **Web** and enter:

   ```
   <BACKEND_URL>/v1/user-integration/oauth/outlook-calendar/callback
   ```

5. Click **Register**. On the app's **Overview**, copy the **Application (client) ID** and the **Directory (tenant) ID**.
6. Open **Certificates & secrets**, click **New client secret**, and copy its **Value**. It's shown only once, and it expires: note the date, because the integration stops syncing when it does.
7. Open **API permissions**, click **Add a permission > Microsoft Graph > Delegated permissions**, and add **Calendars.Read**. **User.Read** is there already, and **offline_access** is asked for when you sign in.

If your organization requires an admin to approve apps, ask one to click **Grant admin consent** on the same page.

If you already registered an app for [Microsoft Outlook](/homelab/integrations/outlook), you can reuse it: add the **Calendars.Read** permission and the redirect URI above to the same app, and use its IDs and a client secret in step 2.

## 2. Configure Microsoft Outlook Calendar in Canknowpy

1. In Canknowpy, open **Browse Integrations**.
2. Next to **Microsoft Outlook Calendar**, click **Configure Integration**.
3. Paste the **Application (Client) ID**, the **Client Secret** and the **Directory (Tenant) ID**, then click **Save Configuration**.

The tenant ID can stay empty only when the app was registered for accounts in any organization or personal accounts.

## 3. Connect Your Calendar

1. Click **Add Integration** next to Microsoft Outlook Calendar.
2. Optionally, enter a **Name**, then click **Connect to Microsoft Outlook Calendar**. Microsoft's sign-in opens in a new tab.
3. Sign in and click **Accept**.

Microsoft sends you back to Canknowpy, which opens the new integration's page and starts the first sync.

## What It Indexes

- Every event on your default calendar from ten years ago to 180 days ahead: its title, time, location and description.
- Each occurrence of a repeating event, on its own.
- The organizer and the attendees, by name and email address.
- Cancelled meetings aren't indexed. Other calendars on the account aren't read.

Times are shown in the time zone the event was made in. Clicking a result opens the event in Outlook on the web.

After the first sync, Canknowpy asks Microsoft only for what changed. Events you delete or cancel are removed on the next sync. As time passes, events further ahead are picked up as they come within 180 days.

Everyone you share this integration with can find every event it indexed.

## Troubleshooting

**Microsoft says the redirect URI doesn't match.** The address added in step 1 doesn't match `<BACKEND_URL>` exactly, including `http` or `https` and the port.

**Microsoft says the app isn't found in the directory, or to use a tenant-specific endpoint.** The tenant ID is missing or wrong. Copy it from the app's **Overview** and reconfigure.

**The integration shows ⚠ Needs re-auth.** The client secret expired, or access was revoked. Create a new secret, reconfigure, and click **Connect to Microsoft Outlook Calendar** again.

**Still stuck?** Ask at [answers.canknowpy.com](https://answers.canknowpy.com). It searches these docs with Canknowpy and writes an answer with links to the pages it used.
