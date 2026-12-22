---
title: Salesforce
sidebar_label: Salesforce
---

# Salesforce

Indexes the accounts, contacts, opportunities, cases and leads in Salesforce. You connect it by signing in to Salesforce.

**Objective:** make your Salesforce records searchable in Yew Search.

**Done when:** the integration shows **✓ Active** in [My Integrations](/homelab/integrations/my-integrations) and your records show up in search.

Yew Search only reads. It can't create, change or delete records.

:::note New
This integration is in early testing and should not be used in a production environment. Its setup steps follow Salesforce's documentation, so names in Setup may differ slightly. If something doesn't work, tell us at [answers.yewsearch.com](https://answers.yewsearch.com).
:::

## Before You Start

Decide the address of your backend, because Salesforce needs it now and only accepts an `https` address or `localhost`:

- **Using Yew Search only on the machine it runs on:** the default `http://localhost:8443` works.
- **Using Yew Search from other devices:** put the backend behind HTTPS first, and set `BACKEND_URL` and `OAUTH_REDIRECT_BASE_URL` in `docker-compose.yaml` to that address. A plain LAN address such as `http://192.168.1.50:8443` doesn't work. See [Reaching Yew Search From Another Machine](/homelab/installation/docker#reaching-yew-search-from-another-machine).

In the steps below, `<BACKEND_URL>` means that value.

## 1. Create an External Client App

1. In Salesforce, open **Setup** and search for **External Client App Manager**. Click **New External Client App**.
2. Name it, such as "Yew Search", and enter a contact email.
3. Under **API (Enable OAuth Settings)**, tick **Enable OAuth** and enter this **Callback URL**:

   ```
   <BACKEND_URL>/v1/user-integration/oauth/salesforce/callback
   ```

4. Add the OAuth scopes **Manage user data via APIs (api)** and **Perform requests at any time (refresh_token, offline_access)**.
5. Keep **Require secret for Web Server Flow** ticked, untick **Require Proof Key for Code Exchange (PKCE)**, and click **Create**.
6. On the app's **Settings** tab, under **OAuth Settings**, click **Consumer Key and Secret** and copy both.
7. Search Setup for **My Domain** and copy your **Current My Domain URL**, such as `your-company.my.salesforce.com`.

Older orgs can use a connected app from **App Manager** instead, with the same callback URL and scopes.

## 2. Configure Salesforce in Yew Search

1. In Yew Search, open **Browse Integrations**.
2. Next to **Salesforce**, click **Configure Integration**.
3. Enter the **Salesforce URL**, and paste the **Consumer Key** and **Consumer Secret**, then click **Save Configuration**.

## 3. Connect Your Account

1. Click **Add Integration** next to Salesforce.
2. Optionally, enter a **Name**, then click **Connect to Salesforce**. Salesforce's sign-in opens in a new tab.
3. Sign in and click **Allow**.

Salesforce sends you back to Yew Search, which opens the new integration's page and starts the first sync.

## What It Indexes

- Accounts, contacts, opportunities, cases and leads that your Salesforce user can see.
- Each record's name, description and text fields, custom fields included, as `Field: value` lines. A case's number and comments are searchable too.
- The owner and the creator. Files and activities aren't read.

Clicking a result opens the record in Salesforce.

After the first sync, only records that changed are read. Deleted records are removed within a week.

Everyone you share this integration with can find every record it indexed.

## Troubleshooting

**Salesforce says the redirect URI doesn't match.** The callback URL in step 1 doesn't match `<BACKEND_URL>` exactly, including `http` or `https` and the port.

**Salesforce says the PKCE code is missing.** Untick **Require Proof Key for Code Exchange (PKCE)** on the app.

**The integration shows ⚠ Needs re-auth.** Access was revoked, or the refresh token expired under the app's policies. Click **Connect to Salesforce** again.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
