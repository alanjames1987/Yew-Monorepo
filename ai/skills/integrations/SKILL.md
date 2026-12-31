---
name: integrations
description: Use when creating or modifying Canknowpy integration plugins under backend/src/integration, including manifest, credentials, task routing, lifecycle methods, and polling/idempotency compatibility.
---

# Skill: Integrations

Use this skill when the user asks to create or modify integration plugins.

## Goal

Create integrations that match Canknowpy's existing plugin architecture and
are easy to extend.

## Read first

1. `ai/workflows/create-integration.md`
2. `docs/developer-docs/integration/writing-integrations.md`
3. `docs/developer-docs/integration/idempotency.md`
4. `docs/developer-docs/integration/oauth.md` (only if OAuth is required)
5. `backend/src/integration/_base/main.ts`
6. `backend/src/integration/_base/LANGUAGE.md` (manifest UI DSL; supported `controlFlow` field types and structure)
7. Example integrations:
   - `backend/src/integration/hello-world/`
   - `backend/src/integration/gmail/`

Manifest guardrails:

- Build `controlFlow` as an array of supported field definitions from `LANGUAGE.md`.
- Do not introduce unsupported wrapper types (for example, `type: "form"`) unless frontend support exists.
- Set `authType` accurately: `"oauth"` for integrations requiring an external auth redirect, `"credentials"` (default) for integrations authenticated purely by user-supplied fields.

If the integration needs a service outside Canknowpy (its own container, like the
crawler's headless browser), add a static `checkAvailability()` returning
`IntegrationAvailability` (`_base/main.ts`). The frontend then warns
generically - never add integration-specific frontend code for this. See
`docs/developer-docs/integration/writing-integrations.md` "Declaring What the
Integration Needs".

## Required output shape

Every integration should include:

- `manifest.json`
- `src/main.ts` with `integration()` export
- Task model with `start` support
- Credentials model
- `runTask` routing to task handlers

Every integration task result must also match the polling persistence contract:

```ts
{
  output: Array<{
    code: number; // Persisted when id is present (including non-200)
    id?: string; // Required for persistence/idempotency
    content?: Record<string, any>; // Integration-specific payload
    timestamp?: Date | null; // External system timestamp
    searchableText: string; // Required for search indexing
  }>;
  tasks?: BaseTask[];
  syncState?: Record<string, any>; // Merged into user_integration.sync_state after output is saved
}
```

Important mapping used by polling:

- `output.id` is treated as the integration item identity.
- Polling saves `output.id` into DB `externalId`.
- Polling persists outputs with `id` present.
- Polling maps `output.content` -> `content`.
- Polling maps `output.timestamp` -> `externalTimestamp`.
- Polling maps `output.searchableText` -> `searchableText`.
- Polling passes stored `sync_state` in as `credentials.__syncState` (and `config` as `credentials.__config`); a result's `syncState` is shallow-merged back only after its output is saved. See `docs/developer-docs/integration/writing-integrations.md` "Handling Deletions and Updates" and `google-calendar/` for sync-token incremental sync.

Polling precondition - non-obvious, confirmed by hitting it directly on
2026-07-08: `PollingScheduler` unconditionally skips any user-integration
whose `credentials` object has zero keys (`taskCreationSkippedNoCreds`),
**even if the integration's own code never reads any credential value**.
`hello-world` originally shipped with `controlFlow` fields but no
`credentials` block, which meant `client-cli`'s manifest-driven prompt
found nothing to ask for, created the integration with `{}` credentials,
and polling silently skipped it forever. Every integration's manifest
needs a non-empty `credentials` block with at least one field, even if
that field is a placeholder never read by `runTask()` - see
`hello-world/manifest.json` for the pattern (each `controlFlow` field
mirrored in `credentials`, described as "not read by the integration").

Idempotency implication:

- Integrations must set a stable `output.id` for each source item.
- For crawler-style integrations, if idempotency is URL-based, emit canonical URL identity as `output.id` (not `output.externalId`).

## Workflow

1. Determine integration auth type (OAuth or credential-based)
2. Define tasks and payloads
3. Implement integration lifecycle methods (`backend/src/integration/_base/main.ts`):
   - Required (abstract): `validateAuthentication`, `runTask`, and
     `toContent`, which maps a raw fetched item into `BaseContent`
     (`title`, `body`, `source`, `metadata`, `identities`)
   - Optional overrides: `initialize`, `shutdown`, and `toSearchableText`
     (defaults to title plus body)
4. Implement task handlers and output mapping
5. Add/adjust tests
6. Confirm loader and polling compatibility

## Testing Structure

Use the same test layout pattern as existing integrations (for example Gmail):

- Primary integration tests live at `backend/src/integration/<domain>/test/test.spec.ts`. Jest only runs files matching `.spec.ts` (`testRegex` in `backend/package.json`), so a plain `test.ts` never runs.
- Integration implementation stays at `backend/src/integration/<domain>/src/main.ts`.

Testing guidance:

- Prefer deterministic unit-style tests with mocked network calls.
- If a live/integration test is needed, keep it explicit/optional (for example `it.skip(...)`) and isolate credentials in `<integration>/.env`.
- For crawler integration tests, use `https://canknowpy.com` as the domain fixture to keep testing on owned infrastructure.
- Validate output contract fields in tests: `code`, `id`, `content`, `timestamp`, `searchableText`.
- Validate task contract fields in tests: `type`, `payload`.

## Constraints

- Do not introduce MCP servers or external workflow infra for agent tooling in
  this workflow (this is about how agents work, not the product's own MCP
  endpoint in `backend/src/mcp/`)
- Keep changes scoped to integration behavior
- Reuse existing patterns before adding new abstractions
- Match polling/output contract exactly so task-runner can persist results correctly
