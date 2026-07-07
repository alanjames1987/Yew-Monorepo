# client-cli

An AWS-CLI-style dev tool for authenticating and issuing commands against a
**running Yew Search backend, over its HTTP API** - so you can drive the
whole API from a terminal instead of the frontend. It's optimized for
dev/test speed and automation, not consumer polish.

This is different from the built-in backend CLI
(`backend/src/v1/*/commands/*.ts`, see `docs/docs/backend/cli/`):

| | Built-in backend CLI | `client-cli` (this tool) |
|---|---|---|
| Runs | Inside the backend container/process | On your machine, anywhere |
| Talks to | Postgres/services directly | HTTP API only |
| Auth | None (has DB access) | Uses a real session, like a browser would |
| Purpose | Admin/ops on a live system | Simulating a real API client for dev/testing |

See `plans/cli.md` for the original design writeup and decisions behind the
first three commands. Every command below is a thin wrapper around one real
backend endpoint - the contract was pulled from the live Swagger spec
(`<baseUrl>/docs-json`) and cross-checked against the backend source, since
the DTOs sometimes accept fields the controller never actually forwards to
the underlying service (called out below wherever that applies).

## Setup

```bash
cd lab/alan/client-cli
npm install
npm link   # optional: puts `yew` on your PATH
```

Without `npm link`, run everything as `node bin/yew.js <command> ...` instead
of `yew <command> ...`. Run `yew --help` any time for the full command list.

## Auth

### `yew auth --url=<baseUrl> --email=<email>`

Prompts for your password (masked), logs in via `POST /v1/user-session`, and
saves the session cookie to `session.json` at the project root (gitignored),
keyed by `url` so you can hold sessions for multiple remote instances at once:

```json
{
  "http://localhost:8443": {
    "cookie": "connect.sid=s%3A...",
    "email": "you@example.com",
    "createdAt": "2026-07-07T12:00:00.000Z"
  }
}
```

Every other command reads this file. If you only have one saved session, you
can omit `--url` elsewhere and it'll be inferred; with zero or multiple saved
sessions, `--url` is required to disambiguate.

There's no `yew logout` convenience command - to log out locally, delete that
URL's entry from `session.json` (or run `yew auth` again to overwrite it).
`user-session-delete-current` (below) is a different thing: a real
server-side session revocation via the API itself.

## User

### `yew user-bootstrap-status-read-one [--url=<baseUrl>]`

`GET /v1/user/bootstrap-status`. No auth. Tells you whether the target server
still allows creating its first user via bootstrap.

### `yew user-bootstrap-create-one --email=<email> [--name=<name>] [--url=<baseUrl>]`

`POST /v1/user/bootstrap`. No auth. Prompts for a password. Only succeeds
once, when no users exist yet on the target server at all - fails with a 409
afterward. Check `user-bootstrap-status-read-one` first if you're unsure.

### `yew user-create-one --email=<email> [--name=<name>] [--url=<baseUrl>]`

`POST /v1/user`. Prompts for a password. **Does not use or require a saved
session** - this endpoint has no `AuthorizationGuard` on the backend today,
so the call is unauthenticated either way. `--url` still needs to be
resolvable (explicit flag, or the one saved session) so the CLI knows which
server to hit.

### `yew user-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user`. Requires a saved session.

### `yew user-read-current [--url=<baseUrl>]`

`GET /v1/user/me`. Requires a saved session. Reads the logged-in user.

### `yew user-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user/:id`. Requires a saved session.

### `yew user-update-one --id=<id> --name=<name> [--url=<baseUrl>]`

`PATCH /v1/user/:id`. Requires a saved session. Only `name` is updatable
through the API today - password updates aren't exposed over HTTP, only via
the backend's built-in `user:update-password` CLI command.

### `yew user-delete-one --id=<id> [--url=<baseUrl>]`

`DELETE /v1/user/:id`. Requires a saved session. **Destructive and
irreversible** - deletes a user account.

## User session

### `yew user-session-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user-session`. Requires a saved session. Lists the logged-in user's
own sessions (server-scoped by `req.session.userId`) - useful for auditing
active logins across devices before revoking one.

### `yew user-session-read-current [--url=<baseUrl>]`

`GET /v1/user-session/me`. Requires a saved session.

### `yew user-session-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-session/:id`. Requires a saved session.

### `yew user-session-delete-current [--url=<baseUrl>]`

`DELETE /v1/user-session/me`. Requires a saved session. Destroys the session
belonging to whichever cookie made the call - a real server-side logout.
**Does not touch the local `session.json` entry** - it'll still hold the now
-invalid cookie until you run `yew auth` again or remove it by hand.

### `yew user-session-delete-one --id=<id> [--url=<baseUrl>]`

`DELETE /v1/user-session/:id`. Requires a saved session. Revokes a specific
session by id (e.g. one you saw in `user-session-read-many` from another
device) - not necessarily the one this CLI is currently using.

## Integration catalog

These list the *types* of integrations the server knows about (gmail,
crawler, ftp, etc.) - not a specific user's connections (that's
`user-integration-*` below).

### `yew integration-read-many [--q=<term>] [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/integration`. Requires a saved session.

### `yew integration-read-one --domain=<domain> [--url=<baseUrl>]`

`GET /v1/integration/:domain`. Requires a saved session.

### `yew integration-icon-read-one --domain=<domain> [--out=<path>] [--url=<baseUrl>]`

`GET /v1/integration/:domain/icon.png`. Requires a saved session. Saves the
PNG to disk (default `<domain>-icon.png` in the current directory).

## User integration

### `yew user-integration-create-one --domain=<domain> [--integration-id=<id>] [--poll-interval-minutes=<n>] [--status=<status>] [--url=<baseUrl>]`

`POST /v1/user-integration`. Requires a saved session.

- `integrationId` and `integrationDomain` are kept as separate flags
  (`--integration-id`, `--domain`) since the split is legacy from an earlier
  backend version. If `--integration-id` is omitted, it defaults to
  `--domain`.
- Credentials are gathered interactively: the CLI reads
  `backend/src/integration/<domain>/manifest.json` from this checkout and
  prompts for each field in its `credentials` block, masking anything with
  "password", "secret", or "token" in its name. This assumes your local
  checkout's integration set matches the remote server's. If no manifest is
  found for the domain, the integration is created with empty credentials.
- Doesn't fit OAuth-based integrations (gmail) well, since there's nothing to
  hand-type - use `user-integration-authorize` for those instead.

### `yew user-integration-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user-integration`. Requires a saved session. Lists the logged-in
user's integrations with their sync status.

The backend also supports filtering this list by `userId`, `integrationId`,
and `status` - not wired up as flags here yet, to keep this in line with
`user-read-many`'s flag set. Say the word if you want those exposed too.

### `yew user-integration-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-integration/:id`. Requires a saved session.

### `yew user-integration-update-one --id=<id> [--credentials=<json>] [--config=<json>] [--meta=<json>] [--poll-interval-minutes=<n>] [--url=<baseUrl>]`

`PATCH /v1/user-integration/:id`. Requires a saved session. Unlike
`user-integration-create-one`'s manifest-driven interactive prompts, this is
a partial update - `--credentials`, `--config`, and `--meta` each take a raw
JSON string (e.g. `--credentials='{"refreshToken":"..."}'`) instead of
re-walking every manifest field, since you're usually only changing one
thing.

### `yew user-integration-delete-one --id=<id> [--url=<baseUrl>]`

`DELETE /v1/user-integration/:id`. Requires a saved session. **Destructive**
- disconnects the integration (does not delete previously synced content;
see `user-integration-content-read-many` to check).

### `yew user-integration-reauth-url-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-integration/:id/reauth-url`. Requires a saved session. For an
*existing* user integration that needs re-authentication
(`syncStatus: REAUTH_REQUIRED`). Prints the OAuth URL - open it in a browser
to finish; the CLI can't complete an OAuth consent flow itself.

### `yew user-integration-authorize --domain=<domain> [--url=<baseUrl>]`

`GET /v1/user-integration/oauth/:integration/authorize`. Requires a saved
session. The entry point for connecting a *new* OAuth-based integration
(gmail) - the endpoint normally 302s a browser straight to the provider's
consent screen, so this command reads the `Location` header instead of
following it and prints the URL for you to open manually.

### `yew user-integration-debug-polling-due-read-many [--url=<baseUrl>]`

`GET /v1/user-integration/debug/polling-due`. No auth required - this route
has no `AuthorizationGuard`. Dev-only: the backend 404s this unless the
*target server* has `NODE_ENV=development`, regardless of how this CLI is
run locally.

### `yew user-integration-debug-tasks-queued-read-many [--skip=<n>] [--limit=<n>] [--url=<baseUrl>]`

`GET /v1/user-integration/debug/tasks-queued`. No auth required - this route
has no `AuthorizationGuard`. Dev-only: the backend 404s this unless the
*target server* has `NODE_ENV=development`, regardless of how this CLI is
run locally.

Lists tasks currently sitting in the backend's `task-runner` Bull queue
(waiting, active, delayed, paused, completed, failed), across all
integrations - useful for seeing what's actually backed up when a poller
looks stuck. `skip`/`limit` paginate a global, newest-first view built by
merging and re-sorting Bull's per-status job lists, since Bull itself only
paginates within a single status at a time.

## User integration content

### `yew user-integration-content-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user-integration-content`. Lists synced content (emails, messages,
crawled pages, etc.) across integrations.

**Note:** this endpoint currently has **no `AuthorizationGuard`** on the
backend - unlike `/v1/user-integration` and unlike its own `readOne` route.
It also doesn't scope results to the calling user by default (no implicit
`userId` filter), so an unauthenticated caller who knows/guesses IDs could
list other users' synced content. This command still requires/sends a saved
session anyway, matching how the endpoint *should* behave, but the gap
itself lives on the backend and is worth fixing there separately.

The backend also supports filtering by `inUserIds`/`ninUserIds`,
`inUserIntegrationIds`/`ninUserIntegrationIds`,
`inIntegrationDomains`/`ninIntegrationDomains`, and
`inExternalIds`/`ninExternalIds` - not wired up as flags here yet.

### `yew user-integration-content-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-integration-content/:id`. Requires a saved session - unlike its
own `readMany` route, this one does have an `AuthorizationGuard`.

## Search

### `yew search --q=<query> [--limit=<n>] [--skip=<n>] [--created-at-from=<isoDate>] [--created-at-to=<isoDate>] [--in-user-integration-ids=<id1,id2>] [--nin-user-integration-ids=<id1,id2>] [--url=<baseUrl>]`

`GET /v1/search`. Requires a saved session. Full-text search across all of
the logged-in user's synced content (results are the same
`UserIntegrationContent` shape as `user-integration-content-read-many`). Also
records the query for analytics server-side, same as a normal search from
the frontend would.

- `--q` is required (1-500 characters).
- `--in-user-integration-ids` / `--nin-user-integration-ids` take
  comma-separated UUIDs and are sent as repeated query params
  (`?inUserIntegrationIds=a&inUserIntegrationIds=b`), matching how
  `class-validator`'s `@IsArray()` expects array query params.
- The query DTO also accepts `sortKey`, `sortValue`, `inIds`, `ninIds`,
  `updatedAtFrom`, `updatedAtTo` - but the controller never forwards those to
  the search service, so they're dead parameters today and intentionally
  left off this command instead of implying they do something.

## Ops / health

Not versioned under `/v1`, no auth on any of these.

### `yew healthcheck [--url=<baseUrl>]`

`GET /healthcheck`. Plain-text `OK` liveness check.

### `yew secretcheck [--url=<baseUrl>]`

`GET /secretcheck`. Returns argon2 *hashes* of a few configured secrets
(Postgres URL, Google OAuth client ID/secret) - never the secrets
themselves - so you can confirm they're set on the target server. Each call
produces a different hash (argon2 salts randomly), so this confirms
presence/non-emptiness, not equality across calls.

### `yew databasecheck [--url=<baseUrl>]`

`GET /databasecheck`. Postgres connectivity info (`postgresIsInitialized`,
`postgresDatabase`, `postgresType`).

### `yew metrics [--url=<baseUrl>]`

`GET /metrics`. Prometheus metrics in plain-text exposition format.

Not wrapped: `GET /integrationcheck` (the backend handler is incomplete and
throws/returns nothing today) and `GET /` (returns an empty string - nothing
to show).

## Testing (dev/test fixture scaffolding)

These back the backend's own e2e tests (`backend/src/v1/testing`), not real
product functionality. No auth. Included for completeness since they're real
endpoints, but there's little reason to reach for them outside backend test
debugging.

### `yew testing-read-many [--url=<baseUrl>]`

`GET /v1/testing`.

### `yew testing-session-set [--url=<baseUrl>]`

`GET /v1/testing/session/set`. Despite being a `GET`, this writes fixed test
values into the express-session tied to whatever cookie the request carries
(or a fresh anonymous session if none) - matches the actual backend route,
not a CLI design choice.

### `yew testing-session-get [--url=<baseUrl>]`

`GET /v1/testing/session/get`. Reads back whatever is currently in that
session.

## Notes

- No external dependencies beyond `prettier` (dev-only). Uses Node's global
  `fetch` and a hand-rolled masked-password prompt - matches the plain-Node
  convention used by the other `lab/alan/*` projects.
- `session.json` contains live session cookies - never commit it (it's
  gitignored already).
- Every command's flags map directly to camelCase backend field names via
  kebab-case CLI flags (e.g. `--poll-interval-minutes` -> `pollIntervalMinutes`),
  handled by `src/args.js`.
