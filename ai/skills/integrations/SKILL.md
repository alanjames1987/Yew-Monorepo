---
name: integrations
description: Use when creating or modifying Yew integration plugins under backend/src/integration, including manifest, credentials, task routing, lifecycle methods, and polling/idempotency compatibility.
---

# Skill: Integrations

Use this skill when the user asks to create or modify integration plugins.

## Goal

Create integrations that match Yew Search's existing plugin architecture and
are easy to extend.

## Read first

1. `ai/workflows/create-integration.md`
2. `docs/docs/integration/writing-integrations.md`
3. `docs/docs/integration/idempotency.md`
4. `docs/docs/integration/oauth.md` (only if OAuth is required)
5. `backend/src/integration/_base/main.ts`
6. Example integrations:
   - `backend/src/integration/hello-world/`
   - `backend/src/integration/gmail/`

## Required output shape

Every integration should include:

- `manifest.json`
- `src/main.ts` with `integration()` export
- Task model with `start` support
- Credentials model
- `runTask` routing to task handlers

## Workflow

1. Determine integration auth type (OAuth or credential-based)
2. Define tasks and payloads
3. Implement integration lifecycle methods
4. Implement task handlers and output mapping
5. Add/adjust tests
6. Confirm loader and polling compatibility

## Constraints

- Do not introduce MCP or external workflow infra
- Keep changes scoped to integration behavior
- Reuse existing patterns before adding new abstractions
