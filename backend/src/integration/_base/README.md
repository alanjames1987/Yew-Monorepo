# Base Integration

The contract every integration implements. `_base` isn't an integration
itself: the loader skips this directory.

## Files

- **`main.ts`**: `BaseIntegration` and the shared types, imported by every
  integration as `../../_base/main`.
- **`LANGUAGE.md`**: reference for the field objects in a manifest's
  `controlFlow` and `configFlow` (field types, validation, the `redacted`
  rule for which stored values the API returns). It also sketches
  conditional fields and sections; check
  `frontend/src/lib/components/integration/DynamicIntegrationForm.svelte` for
  what the form renders today.
- **`manifest.json`**, **`strings.json`**, **`icon.png`**: placeholders in the
  same shape as a real integration's. Nothing loads them.

## BaseIntegration

An integration extends `BaseIntegration` and implements:

- **`validateAuthentication()`**: checks the saved credentials, for example
  by calling an authenticated endpoint. Only the integrations' own tests call
  it today; the backend doesn't run it when an integration is saved.
- **`runTask(task)`**: runs one task and returns a `BaseTaskResult`.
- **`toContent(raw)`**: maps whatever the integration fetched into
  `BaseContent`.

Optional overrides:

- **`initialize()`**: called before every task (open a connection, set
  OAuth tokens).
- **`shutdown()`**: called after every task, success or failure (close the
  connection).
- **`toSearchableText(content)`**: the default joins `title` and `body`;
  integrations add the URL, path, addresses or names they want searchable.
- **`static checkAvailability()`**: returns `IntegrationAvailability` when
  the integration needs something outside Canknowpy (the crawler's headless
  browser). Reported with `GET /v1/integration`.

OAuth integrations also add the static `generateAuthorizationUrl()`,
`exchangeCodeForTokens()` and `validateTokens()` described in
`docs/developer-docs/integration/oauth.md`.

### Constructor

`IntegrationLoaderService.getInstance()` builds a new instance for every task:

```ts
constructor(
  credentials,
  contentExists?,
  credentialService?,
  userIntegrationId?,
  logger?,
  contentStateReader?,
  manifest?,
  knownExternalIdsReader?,
)
```

`credentials` is the stored credentials object plus the reserved keys the
task worker adds: `__config` (`user_integration.config`), `__syncState`
(`user_integration.sync_state`), `__integrationConfig` (the user's
`configFlow` values for this integration) and `__forceRefetch`. The
constructor sets `this.forceRefetch` from `__forceRefetch`; integrations read
the others themselves.

### Helpers

- **`getCredential(key)`**: the raw stored value.
- **`getCredentialWithManifestDefault(key)`**: the stored value, or the
  manifest's `credentials[key].default` when it's missing or blank.
- **`contentExists(ids)`**: which of these external ids are already saved.
- **`getContentState(ids)`**: the saved `ContentState` (timestamps, content,
  searchable text) for each id, for change detection.
- **`getKnownExternalIds(prefix)`**: every saved, non-deleted external id
  that starts with `prefix`, for detecting removed items.
- **`forceRefetch`**: true during a user-triggered force re-sync; the
  integration should ignore its "already have this" checks.

In the task worker these lookups go to the backend over the internal worker
API (`_polling/backend-client.ts`). When a lookup isn't passed, the defaults
report nothing as saved.

## Types

- **`BaseTask`**: `{ type, payload }`. The first task of every sync is
  `start`; the integration names the rest.
- **`BaseTaskResult`**: `output` (items found), `tasks` (follow-up tasks to
  queue) and optional `syncState` (keys merged into
  `user_integration.sync_state` after the output is saved; a key set to
  `null` is cleared).
- **`BaseTaskOutput`**: `code`, `id` (the external id, required for the
  output to be saved), `content`, `timestamp`, `searchableText`, and
  `deleted`. With `deleted: true` only `id` is read, and the saved row is
  soft-deleted.
- **`BaseContent`**: `title`, `body`, `source`, `metadata` and `identities`.
  `metadata` is stored but not indexed, so anything searchable belongs in
  `body` or `searchableText`.
- **`Identity`**: `{ value, role }` with `role` one of `sender`, `recipient`,
  `organizer`, `participant`. `value` must be lowercased by the integration.
- **`BaseAuthCredentials`**: base class for an integration's credential type.
- **`ContentExistenceChecker`**, **`ContentStateReader`**,
  **`KnownExternalIdsReader`**, **`ContentState`**: the lookup signatures
  above.
- **`IntegrationAvailability`**: `{ available, title?, message?, docsUrl? }`.
