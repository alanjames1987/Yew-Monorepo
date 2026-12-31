# client-cli

An AWS-CLI-style dev tool for authenticating and issuing commands against a
**running Canknowpy backend, over its HTTP API** - so you can drive the
whole API from a terminal instead of the frontend. It's optimized for
dev/test speed and automation, not consumer polish.

See `plans/cli.md` for the original design. Every command below is a thin
wrapper around one backend endpoint; the source of truth is the controller
and DTOs under `backend/src/` (or `<baseUrl>/docs-json`). The backend rejects
unknown body and query fields, so flags only cover fields the DTOs accept.

Most `/v1` routes sit behind `AuthorizationGuard` and a grant check: a saved
session gets you in, and the logged-in user also needs the matching grant
(for example `user.createOne`) or the call fails with a 403.

## Setup

```bash
cd lab/alan/client-cli
npm install
npm link   # optional: puts `canknowpy` on your PATH
```

Without `npm link`, run everything as `node bin/canknowpy.js <command> ...` instead
of `canknowpy <command> ...`. Run `canknowpy --help` any time for the full command list.

## Auth

### `canknowpy auth --url=<baseUrl> --email=<email>`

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

Every other command reads this file. There are no named profiles: a "dev"
and a "prod" session are just two entries keyed by their base URLs. With
exactly one saved session you can omit `--url` and it's inferred; with zero
or several (dev and prod both saved), `--url` is required on every call.
Sessions expire server-side, so if commands start failing with a 401, run
`canknowpy auth` again.

There's no `canknowpy logout` convenience command - to log out locally, delete that
URL's entry from `session.json` (or run `canknowpy auth` again to overwrite it).
`user-session-delete-current` (below) is a different thing: a real
server-side session revocation via the API itself.

## Organization

Every request runs in one organization. If the account is in only one,
nothing is needed. If it's in more, name one, or requests fail with
`organization.required`:

```bash
CANKNOWPY_ORGANIZATION_ID=<organization id> node bin/canknowpy.js user-integration-read-many
```

## User

### `canknowpy user-sign-up-status-read-one [--url=<baseUrl>]`

`GET /v1/user/sign-up-status`. No auth. `firstRun` is true while the server
has no accounts; `canSignUp` says whether `user-sign-up` would work now (first
run, or the server sets `ALLOW_SIGNUP`).

### `canknowpy user-sign-up --email=<email> --organization=<name> [--name=<name>] [--url=<baseUrl>]`

`POST /v1/user/sign-up`. No auth. Prompts for a password. Makes an account and
an organization it owns; on first run that organization is the server's
default one. Fails with a 403 (`SIGN_UP_CLOSED`) after first run unless the
server sets `ALLOW_SIGNUP`. The backend logs the new account in on the same
request, so the CLI saves the returned cookie to `session.json` as `canknowpy auth`
would.

There's no command to make an account for someone else: people join by
accepting an invitation.

### `canknowpy user-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user`. Requires a saved session.

### `canknowpy user-read-current [--url=<baseUrl>]`

`GET /v1/user/me`. Requires a saved session. Reads the logged-in user.

### `canknowpy user-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user/:id`. Requires a saved session.

### `canknowpy user-update-one --id=<id> --name=<name> [--url=<baseUrl>]`

`PATCH /v1/user/:id`. Requires a saved session. You can only update your
own account. Only `name` is updatable through the API; there's no way to
change a password yet.

### `canknowpy user-delete-one --id=<id> [--url=<baseUrl>]`

`DELETE /v1/user/:id`. Requires a saved session. You can only delete your
own account. **Destructive and irreversible.**

## User Session

### `canknowpy user-session-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user-session`. Requires a saved session. Lists the logged-in user's
own sessions (server-scoped by `req.session.userId`) - useful for auditing
active logins across devices before revoking one.

### `canknowpy user-session-read-current [--url=<baseUrl>]`

`GET /v1/user-session/me`. Requires a saved session.

### `canknowpy user-session-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-session/:id`. Requires a saved session.

### `canknowpy user-session-delete-current [--url=<baseUrl>]`

`DELETE /v1/user-session/me`. Requires a saved session. Destroys the session
belonging to whichever cookie made the call - a real server-side logout.
**Does not touch the local `session.json` entry** - it'll still hold the now
-invalid cookie until you run `canknowpy auth` again or remove it by hand.

### `canknowpy user-session-delete-one --id=<id> [--url=<baseUrl>]`

`DELETE /v1/user-session/:id`. Requires a saved session. Revokes a specific
session by id (e.g. one you saw in `user-session-read-many` from another
device) - not necessarily the one this CLI is currently using.

## Integration Catalog

These list the *types* of integrations the server knows about (gmail,
crawler, ftp, etc.) - not a specific user's connections (that's
`user-integration-*` below).

### `canknowpy integration-read-many [--q=<term>] [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/integration`. Requires a saved session.

### `canknowpy integration-read-one --domain=<domain> [--url=<baseUrl>]`

`GET /v1/integration/:domain`. Requires a saved session.

### `canknowpy integration-icon-read-one --domain=<domain> [--out=<path>] [--url=<baseUrl>]`

`GET /v1/integration/:domain/icon.png`. Requires a saved session. Saves the
PNG to disk (default `<domain>-icon.png` in the current directory).

## User Integration

### `canknowpy user-integration-create-one --domain=<domain> [--name=<name>] [--config=<json>] [--poll-interval-minutes=<n>] [--url=<baseUrl>]`

`POST /v1/user-integration`. Requires a saved session. `--config` takes a raw
JSON string.

- Credentials are gathered interactively: the CLI reads
  `backend/src/integration/<domain>/manifest.json` from this checkout and
  prompts for each field in its `credentials` block, masking anything with
  "password", "secret", or "token" in its name. This assumes your local
  checkout's integration set matches the remote server's. If no manifest is
  found for the domain, the integration is created with empty credentials.
- Doesn't fit OAuth-based integrations (gmail) well, since there's nothing to
  hand-type - use `user-integration-authorize` for those instead.

### `canknowpy user-integration-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user-integration`. Requires a saved session. Lists the logged-in
user's integrations with their sync status.

The backend also supports filtering by `inUserIds`/`ninUserIds`,
`integrationDomain` and `syncStatus` - not wired up as flags here yet.

### `canknowpy user-integration-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-integration/:id`. Requires a saved session.

### `canknowpy user-integration-update-one --id=<id> [--name=<name>] [--credentials=<json>] [--config=<json>] [--poll-interval-minutes=<n>] [--sync-status=active|paused] [--url=<baseUrl>]`

`PATCH /v1/user-integration/:id`. Requires a saved session. Unlike
`user-integration-create-one`'s manifest-driven interactive prompts, this is
a partial update - `--credentials` and `--config` each take a raw
JSON string (e.g. `--credentials='{"refreshToken":"..."}'`) instead of
re-walking every manifest field, since you're usually only changing one
thing.

### `canknowpy user-integration-delete-one --id=<id> [--url=<baseUrl>]`

`DELETE /v1/user-integration/:id`. Requires a saved session. **Destructive**
- disconnects the integration (does not delete previously synced content;
see `user-integration-content-read-many` to check).

### `canknowpy user-integration-reauth-url-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-integration/:id/reauth-url`. Requires a saved session. For an
*existing* user integration that needs re-authentication
(`syncStatus: reauth_required`). Prints the OAuth URL - open it in a browser
to finish; the CLI can't complete an OAuth consent flow itself.

### `canknowpy user-integration-authorize --domain=<domain> [--url=<baseUrl>]`

`GET /v1/user-integration/oauth/:integration/authorize`. Requires a saved
session. The entry point for connecting a *new* OAuth-based integration
(gmail) - the endpoint normally 302s a browser straight to the provider's
consent screen, so this command reads the `Location` header instead of
following it and prints the URL for you to open manually.

Polling and task queues now run on Hatchet; there is no HTTP route for them.
Use the Hatchet dashboard or the backend logs to see what's queued.

## User Integration Content

### `canknowpy user-integration-content-read-many [--skip=<n>] [--limit=<n>] [--sort-key=<key>] [--sort-value=<asc|desc>] [--url=<baseUrl>]`

`GET /v1/user-integration-content`. Requires a saved session. Lists synced
content (emails, messages, crawled pages, etc.) the logged-in user can see.

The backend also supports filtering by `inUserIds`/`ninUserIds`,
`inUserIntegrationIds`/`ninUserIntegrationIds`,
`inIntegrationDomains`/`ninIntegrationDomains`, and
`inExternalIds`/`ninExternalIds` - not wired up as flags here yet.

### `canknowpy user-integration-content-read-one --id=<id> [--url=<baseUrl>]`

`GET /v1/user-integration-content/:id`. Requires a saved session.

## Search

### `canknowpy search --q=<query> [--limit=<n>] [--skip=<n>] [--created-at-from=<isoDate>] [--created-at-to=<isoDate>] [--in-user-integration-ids=<id1,id2>] [--nin-user-integration-ids=<id1,id2>] [--embedding-config-id=<id>] [--rerank-config-id=<id>] [--url=<baseUrl>]`

### `canknowpy search --search-query-id=<id> [--limit=<n>] [--skip=<n>] [--url=<baseUrl>]`

Requires a saved session. Searches the logged-in user's synced content (results are the same `UserIntegrationContent` shape
as `user-integration-content-read-many`).

A search is two calls (Trello qpjOXRxe): `POST /v1/search-query` saves the
search (q, filters, config ids) and returns its id, then
`GET /v1/search/results?searchQueryId=...` runs it for one page. The first
form does both and prints the results response, which includes
`searchQueryId`. Page that same search with the second form instead of
re-running `--q` - paging is a view of one search, so it doesn't create a
new history entry.

- `--q` is required for a new search (1-500 characters).
- `--in-user-integration-ids` / `--nin-user-integration-ids` take
  comma-separated UUIDs.
- `--embedding-config-id` adds a vector search; `--rerank-config-id` reranks.
- `--skip` / `--limit` pick the page; they aren't part of the saved search.

## Ops and Health

Not versioned under `/v1`.

### `canknowpy health [--url=<baseUrl>]`

`GET /health`. No auth. Overall `healthy`/`unhealthy` status plus a check per
component (Postgres, OpenSearch, ...), memory, uptime and version.

### `canknowpy health-status [--url=<baseUrl>]`

`GET /health/status`. Requires a saved session (no grant needed). Liveness,
readiness, live database checks, registered integrations and argon2 *hashes*
of configured secrets - never the secrets themselves. Hashes are salted, so
they confirm a secret is set, not that two calls match.

### `canknowpy metrics [--url=<baseUrl>]`

`GET /metrics`. No auth. Prometheus metrics in plain-text exposition format.

## Notes

- No external dependencies beyond `prettier` (dev-only). Uses Node's global
  `fetch` and a hand-rolled masked-password prompt - matches the plain-Node
  convention used by the other `lab/alan/*` projects.
- `session.json` contains live session cookies - never commit it (it's
  gitignored already).
- Every command's flags map directly to camelCase backend field names via
  kebab-case CLI flags (e.g. `--poll-interval-minutes` -> `pollIntervalMinutes`),
  handled by `src/args.js`.
