# Workflow: Create integration

## Trigger

Use this workflow when a user asks to add a new integration under
`backend/src/integration/`.

## Required context

- `docs/developer-docs/integration/writing-integrations.md`
- `docs/developer-docs/integration/oauth.md` (if OAuth is needed)
- `docs/developer-docs/integration/idempotency.md`
- `backend/src/integration/_base/main.ts`
- Existing examples:
  - `backend/src/integration/hello-world/`
  - `backend/src/integration/gmail/`

## Constraints

- Match current plugin contract (`integration()` export with manifest +
  Integration class)
- Keep integration isolated from core application internals
- Use task-based processing and start-task semantics
- Keep design consistent with polling and idempotency expectations

## Steps

1. Confirm integration type (OAuth vs credentials-based)
2. Define task model (`start` plus integration-specific tasks)
3. Define credentials class and output schema
4. Implement integration class lifecycle:
   - `validateAuthentication` (required, abstract)
   - `runTask` (required, abstract)
   - `toContent` (required, abstract): maps the raw item you fetched into the
     `BaseContent` shape (`title`, `body`, `source`, `metadata`, `identities`)
   - `initialize` and `shutdown` (optional overrides)
   - `toSearchableText` (optional override, defaults to title plus body)
5. Implement handler methods per task type
6. Add manifest and strings metadata
7. Verify loader compatibility and polling behavior
8. Add/update tests and docs

## Deliverables

- New integration directory in `backend/src/integration/<domain>/`
- `manifest.json` with required fields
- `src/main.ts` exporting `integration()`
- Supporting docs/strings/tests as appropriate

## Validation checklist

- Integration is discoverable by `IntegrationLoaderService`
- `start` task produces valid follow-up behavior
- OAuth flow methods exist if OAuth-based
- Idempotency strategy is defined
- Output structure is valid for persistence/search use
