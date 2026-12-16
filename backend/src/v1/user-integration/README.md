# User Integration

A user integration is one connection someone made to an integration: their Gmail account, a crawler pointed at a site, an FTP server, a Jellyfin library. The integration itself (the plugin and its manifest) lives in `backend/src/integration/` and is listed by `../integration/`; this module stores the connection, its credentials and its polling state.

A user can have as many connections as they like, including several of the same domain (two Gmail accounts, a few crawlers). There's no uniqueness on `(userId, integrationDomain)`; the optional `name` column is how they tell them apart.

## Data Model

### `user_integration`

Defined in `entities/user-integration.entity.ts`. Soft-deleted via `deleted_at`.

| Column                  | Type              | Notes                                                                                     |
| ----------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| `id`                    | uuid              | Primary key                                                                               |
| `user_id`               | uuid              | Owner                                                                                     |
| `integration_domain`    | varchar(255)      | The plugin's domain, e.g. `gmail`, `google-calendar`, `crawler`, `ftp`, `jellyfin`        |
| `name`                  | varchar(255), null | User-supplied label. The UI falls back to the integration's own name when it's null      |
| `credentials`           | jsonb             | Whatever the integration needs: OAuth tokens for Gmail, username/password for FTP, etc.   |
| `config`                | jsonb             | Non-secret options                                                                        |
| `last_sync_at`          | timestamptz, null | When the last sync completed                                                              |
| `next_sync_at`          | timestamptz, null | Display only ("Next sync" / overdue in the UI); the scheduler doesn't read it             |
| `sync_state`            | jsonb             | Integration-specific cursors, last-seen ids and so on                                     |
| `sync_status`           | enum              | `active`, `paused`, `error`, `reauth_required`                                            |
| `poll_interval_minutes` | int, default 15   |                                                                                           |
| `created_at`, `updated_at`, `deleted_at` | timestamptz |                                                                              |

There's a unique index on `(user_id, id)`. It isn't about uniqueness; it backs the composite foreign key from `user_integration_content` that ties content to its owner.

Credentials are stored as plaintext jsonb. There's no encryption at rest in the app; that's left to the database's infrastructure.

### What Credentials Get Returned

Responses never echo `credentials` wholesale. `credential-visibility.ts` decides, fail-closed, from the integration's manifest `controlFlow`:

- A stored value is returned in `credentials` only if the manifest declares it as a field and the field isn't `type: "password"` or `"redacted": true`.
- Redacted fields that hold a value are listed by name in `redacted`, so the UI can show "saved, leave blank to keep" without seeing the secret.
- Anything undeclared (like the OAuth tokens Gmail and Google Calendar write) is never returned.

So a Jellyfin connection comes back with its `serverUrl`, while its `apiKey` (a `password` field) only shows up as a name in `redacted`. The entity's `toJSON()` also replaces `credentials` with `***REDACTED***` as a backstop.

Internal readers that need the real values (the poller, credential refresh) use `readOnePolling` / `readManyPolling`, which return full credentials.

## Endpoints

All routes are under `/v1/user-integration` and need a login. Grants are checked on resource `userIntegration`.

| Method | Path                                 | Grant       | What it does                                                                                     |
| ------ | ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------ |
| POST   | `/`                                  | `createOne` | Creates a connection for the caller. 400 if `integrationDomain` isn't a registered plugin        |
| GET    | `/`                                  | `readMany`  | Lists connections. Filters: `inUserIds`, `ninUserIds`, `integrationDomain`, `syncStatus`, plus paging and sort |
| GET    | `/:id`                               | `readOne`   | One connection                                                                                   |
| GET    | `/:id/reauth-url`                    | `updateOne` | Returns `{ url }` to restart OAuth for an existing connection (usually one in `reauth_required`) |
| PATCH  | `/:id`                               | `updateOne` | Updates `name`, `credentials`, `config`, `pollIntervalMinutes`, `syncStatus`                     |
| DELETE | `/:id`                               | `deleteOne` | Soft-deletes the connection and its content. 204                                                 |
| GET    | `/oauth/:integration/authorize`      | `createOne` | Starts OAuth and redirects to the provider. Optional `name` query param                          |
| GET    | `/oauth/:integration/callback`       | none        | Provider redirects here; creates or re-authenticates the connection, then redirects to the frontend |

PATCH merges `credentials` into what's stored instead of replacing them, and ignores empty values, so a secret the user left blank in the settings form keeps its current value. A `pollIntervalMinutes` key inside `credentials` (5 to 1440) is pulled out into the column on both create and update.

## OAuth Flow

OAuth integrations (Gmail, Google Calendar) aren't created through POST; they go through the browser.

1. `GET /oauth/gmail/authorize` checks the caller can create, stores `{ state, integration, userId, name, expiresAt }` in `session.oauth` (5 minutes), resolves the user's per-integration config (for Gmail, the Google client id and secret from `integration_config`) and redirects to the URL from the plugin's static `generateAuthorizationUrl()`.
2. The provider redirects to `GET /oauth/gmail/callback`. The service checks the session, state, expiry and domain, calls the plugin's `exchangeCodeForTokens()` and `validateTokens()`, and then:
   - if `session.oauth.userIntegrationId` is set (it was started from `/:id/reauth-url`), verifies the same user owns that connection, writes the new credentials and sets `sync_status` back to `active`;
   - otherwise creates a new connection through `createOne`.
3. Either way it clears `session.oauth` and redirects to the frontend with a success or error message.

The callback has no request caller of its own; it runs as a system caller (`OAUTH_CALLBACK`) for the user who started `authorize`, tied together by the state token.

## Service Methods

Every public method takes a `Caller` and goes through the recipe in `user-integration.permission.ts`.

| Method                                   | Who can                                                                                                   |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `createOne({ caller, userId, … })`       | Holders of `userIntegration.createOne`; `userId` must be the caller                                        |
| `readMany({ caller, … })`                | `readMany`; your own connections plus ones shared with a team you're on                                   |
| `readOne({ caller, id })`                | `readOne`; same scope                                                                                     |
| `updateOne({ caller, id, … })`           | `updateOne`; owner only. Sharing gives read access, never write                                           |
| `deleteOne({ caller, id })`              | `deleteOne`; owner only                                                                                   |
| `authorize(caller, domain, userId, session, name?)` | Same check as `createOne`                                                                      |
| `callback(domain, code, state, session)` | Open; see above                                                                                           |
| `readOnePolling(id)`, `readManyPolling()` | System callers only (poller, credential refresh, scheduler). Return full credentials                     |
| `readIdsByUserIds(userIds)`              | Internal helper                                                                                           |

A connection someone can't reach is "not found" (`UserIntegrationNotFoundError`, 404), not forbidden.

`createOne` also sets `next_sync_at` to now and attaches every embedding config the user marked Always Apply (best effort; a failure is logged, not thrown). `deleteOne` soft-deletes the row and then calls `UserIntegrationContentService.softDeleteByUserIntegrationId`, so the content stops being readable and searchable.

## Polling

The scheduler (`backend/src/integration/_polling/polling.scheduler.ts`) calls `readManyPolling()`, which returns up to 100 connections that are `active` or `error` and whose `last_sync_at` is null or older than their own `poll_interval_minutes`, never-synced and most overdue first. `error` keeps retrying and clears back to `active` on the next success. `paused` and `reauth_required` are skipped because they need the user.

The poller sets `reauth_required` when a connection's credentials stop working (see `polling.processor.ts`); the user fixes it via `/:id/reauth-url` for OAuth integrations or a PATCH with new credentials for the rest. Tasks run on Hatchet; each plugin's work happens in its `runTask()` (`backend/src/integration/_base/main.ts`).

## Errors

From `user-integration.error.ts`, the ones the controller maps: `UserIntegrationNotFoundError` (404) and `UserIntegrationDomainNotFoundError` (400). The file also defines `UserIntegrationAlreadyExistsError`, `UserIntegrationInvalidCredentialsError`, `UserIntegrationInvalidConfigError` and `UserIntegrationConnectionFailedError`, but this service doesn't throw them.

## Related Files

- `credential-visibility.ts` and its spec
- `commands/user-integration-create.ts`, the `user-integration:create` CLI command
- `../user-integration-content/` for the synced content
- `../team-user-integration/` for sharing a connection with a team
- `backend/src/integration/_base/LANGUAGE.md` for manifest field rules
- `docs/developer-docs/backend/permission-recipes.md`
