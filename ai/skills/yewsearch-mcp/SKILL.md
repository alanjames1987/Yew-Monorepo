---
name: yewsearch-mcp
description: Use when querying a user's indexed Yew Search content through the deployed MCP endpoint at api.yewsearch.com, including search and reading matching records.
---

# Skill: Yew Search MCP

Use the deployed Streamable HTTP MCP server for read-only access to the
authenticated user's indexed content.

## Authentication

The repository-root `.env-services` file contains `YEW_BACKEND_TOKEN`. The
deployed endpoint accepts that value as the `connect.sid` session cookie:

```http
Cookie: connect.sid=<YEW_BACKEND_TOKEN>
```

It does not accept this credential as a Bearer token, a raw `Authorization`
value, or `X-API-Key`. Never print the token or any other `.env-services`
value.

Send JSON-RPC 2.0 `POST` requests to:

```text
https://api.yewsearch.com/mcp
```

Use `Content-Type: application/json` and
`Accept: application/json, text/event-stream`.

## Workflow

1. Call `initialize` when checking connectivity or starting a new MCP
   conversation. A successful response identifies the server as
   `yew-search-mcp`.
2. Call `tools/list` before relying on a tool schema; the server can change
   independently of this checkout.
3. Use `tools/call` with `search` to find relevant content. It accepts `q`
   plus optional `skip` and `limit` (1--100); it has no sort parameter.
4. Use the returned `userIntegrationContentId` with
   `userIntegrationContent.readOne` to inspect the complete record,
   including sender, recipient, labels, and `externalTimestamp` metadata.

The currently deployed server provides `search`,
`userIntegrationContent.readOne`, `userIntegration.readOne`, and `user.me`.
Treat `tools/list` as authoritative.

## Result handling

- Search relevance order is not chronological. For questions about newest or
  oldest messages, compare `externalTimestamp` values and inspect records to
  distinguish incoming messages from sent mail using their metadata.
- Report dates in the user's relevant time zone when it is known; preserve
  the original timestamp when a conversion could be ambiguous.
- Keep retrieved personal content scoped to the user's question. Do not
  expose credentials, session cookies, or unrelated message contents.
