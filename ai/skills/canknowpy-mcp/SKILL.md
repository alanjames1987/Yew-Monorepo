---
name: canknowpy-mcp
description: Use when querying a user's indexed Canknowpy content through the deployed MCP endpoint at api.canknowpy.com, including search and reading matching records.
---

# Skill: Canknowpy MCP

Use the deployed Streamable HTTP MCP server for read-only access to the
authenticated user's indexed content.

## Authentication

The repository-root `.env-services` file contains `CANKNOWPY_BACKEND_TOKEN`. The
deployed endpoint accepts that value as the `connect.sid` session cookie:

```http
Cookie: connect.sid=<CANKNOWPY_BACKEND_TOKEN>
```

That value is a session, so it only works as the cookie, not as a Bearer
token, a raw `Authorization` value, or `X-API-Key`. The endpoint does accept
`Authorization: Bearer <token>` for API keys and MCP OAuth access tokens
(`backend/src/mcp/mcp-authorization.guard.ts`). Never print the token or any
other `.env-services` value.

Send JSON-RPC 2.0 `POST` requests to:

```text
https://api.canknowpy.com/mcp
```

Use `Content-Type: application/json` and
`Accept: application/json, text/event-stream`.

## Workflow

1. Call `initialize` when checking connectivity or starting a new MCP
   conversation. A successful response identifies the server as
   `canknowpy-mcp`.
2. Call `tools/list` before relying on a tool schema; the server can change
   independently of this checkout.
3. Use `tools/call` with `search` to find relevant content. It accepts `q`
   plus optional `skip` and `limit` (1--100), `sortKey`/`sortValue`, id
   filters (`inIds`, `ninIds`, `inUserIntegrationIds`,
   `ninUserIntegrationIds`), `updatedAtFrom`/`updatedAtTo`, and
   `embeddingConfigId`. Use `userIntegration.readMany` to find the
   `userIntegrationId` values to filter by.
4. Use the returned `userIntegrationContentId` with
   `userIntegrationContent.readOne` to inspect the complete record,
   including sender, recipient, labels, and `externalTimestamp` metadata.

The server provides `search`, `userIntegrationContent.readOne`,
`userIntegration.readOne`, `userIntegration.readMany` (the user's connected
integrations), and `user.me` (see `backend/src/mcp/tools/`).
Treat `tools/list` as authoritative.

## Result handling

- Search results come back in relevance order unless you pass `sortKey`. For
  questions about newest or oldest messages, sort by `externalTimestamp` (or
  compare `externalTimestamp` values) and inspect records to
  distinguish incoming messages from sent mail using their metadata.
- Report dates in the user's relevant time zone when it is known; preserve
  the original timestamp when a conversion could be ambiguous.
- Keep retrieved personal content scoped to the user's question. Do not
  expose credentials, session cookies, or unrelated message contents.
