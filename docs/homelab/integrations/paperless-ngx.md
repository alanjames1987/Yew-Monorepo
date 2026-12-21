---
title: Paperless-ngx
sidebar_label: Paperless-ngx
---

# Paperless-ngx

Indexes the documents in your Paperless-ngx archive, including the text it read from scans.

**Objective:** make your Paperless-ngx documents searchable in Yew Search.

**Done when:** your documents show up in search results.

## Before You Start

You need the address of your Paperless-ngx server, and an API token. The server must be reachable from the machine Yew Search runs on.

To get the token, sign in to Paperless-ngx, click your username, choose **My Profile**, and copy the **API Auth Token**. If there isn't one yet, click the button next to the field to create it.

Yew Search sees the documents that user can see, and only reads them. To give it less access, create a separate Paperless-ngx user that can only view documents, correspondents, document types and tags, and use that user's token.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Paperless-ngx**.
2. Optionally, enter a **Name**.
3. Enter the **Server URL**, such as `https://paperless.example.com`, and the **API Token**.
4. Click **Add Integration**.

The first sync starts in the background.

## What It Indexes

- Every document's title, notes, original file name and text. Paperless-ngx has already read the text from scans, so they're searchable too.
- The document's correspondent, document type and tags, so searching for "Contoso" also finds the documents filed under Contoso. Renaming one of these doesn't update documents that are already indexed until they change. Click **Resync** on the integration's page to update them all.
- The date is the document's own date from Paperless-ngx, not the day it was added.

Clicking a result opens the document in Paperless-ngx.

Each sync reads only new and changed documents. Documents you delete in Paperless-ngx are removed from search on the next sync.

## Troubleshooting

**The integration shows ⚠ Needs re-auth.** Paperless-ngx refused the token, usually because it was replaced. Copy the new one from **My Profile** and update the integration's settings.

**The error says Paperless-ngx can't be reached.** Check the address, including `http` or `https` and the port. If both run in Docker, `localhost` means Yew Search's own container, so use the server's name or IP address.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
