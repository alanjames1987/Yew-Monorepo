---
title: API Keys
sidebar_label: API Keys
---

import DocVideo from '@site/src/components/DocVideo';

# API Keys

**Objective:** let a script or an AI tool search your Yew Search data.

**Done when:** your tool gets results from Yew Search using the key.

## What an API Key Does

An API key lets a program act as you without logging in. It works on Yew Search's API and on its MCP server, which is how AI tools such as Claude connect to your data. A key can do everything you can. There are no per-key permissions yet, so only give a key to tools you trust.

**API Keys** only shows in the sidebar if you can make keys. If it's missing, ask an admin to turn on **API keys and app connections** for you (see [Permissions](../admin/permissions.md)).

## Creating a Key

1. Open **API Keys** in the sidebar and click **New API Key**.
2. Optionally, enter a **Name** that says what it's for, such as "Claude Code".
3. Click **Create**.

Yew Search shows the full key once. Copy it and store it somewhere safe. Once you close the dialog it can't be shown again, only revoked.

<DocVideo src="/video/api-key-mcp.mp4" title="Creating an API key, then adding Yew Search to Claude Code over MCP and asking it a question" />

## Using a Key

Send the key in the `Authorization` header:

```bash
Authorization: Bearer <key>
```

### Connecting an AI Tool With MCP

Yew Search's MCP server is at `<BACKEND_URL>/mcp`, for example `http://localhost:8443/mcp`. Add it to your AI tool as a remote (HTTP) MCP server with the header above. For example, in Claude Code:

```bash
claude mcp add --transport http yew http://localhost:8443/mcp \
  --header "Authorization: Bearer <key>"
```

The tool can then:

- **search** your indexed content, with optional filters for integrations and dates
- **read** one search result's full content
- **list** your integrations and their sync status
- see your name and email

It can't change anything in Yew Search. Searches it runs appear in [Search History](/homelab/search/search-history) under **MCP**.

AI tools that support MCP's OAuth sign-in, such as Claude's connectors, don't need a key: add the same address without the header, and the tool sends you to Yew Search to sign in. They find the sign-in pages from `OAUTH_REDIRECT_BASE_URL` (or `BACKEND_URL` if that's empty), so it must be an address the AI tool can reach.

## Managing Keys

The list shows each key's name, the key with all but its last group of characters hidden, and when it was created. **Edit** renames a key. **Revoke** stops it working immediately, and anything using it loses access. Revoking can't be undone.
