---
name: backend-admin-cli
description: Use when you need to administer a local Canknowpy backend directly - create/reset a user, create a test integration, or wipe and recreate the local database. Wraps the backend's built-in `pnpm run cli` commands and the docker compose reset recipe.
---

# Skill: Backend Admin CLI

Two different CLIs exist in this repo - don't confuse them:

| | This skill (`pnpm run cli`) | `ai/skills/client-cli/SKILL.md` (`yew`) |
|---|---|---|
| Runs | Inside the backend process/container | Anywhere, over HTTP |
| Talks to | Postgres directly | The backend's HTTP API |
| Auth | None - has direct DB access | Real session, like a browser |
| Purpose | Local admin/bootstrapping | Simulating a real API client |

Every command lives in a `commands/` folder under `backend/src/` and is
registered in `backend/src/cli/cli.module.ts`; run `pnpm run cli --help` for
the live list. `docs/developer-docs/backend/cli/writing-commands.md` explains
how they're built. This skill covers all of them, plus the reset recipe.

## Running commands

Native local dev (backend running via `pnpm run start:dev`):

```bash
cd backend
pnpm run cli <command-name> [options]
```

Against the containerized backend (repo-root `docker-compose.yaml`):

```bash
docker exec -it yew-backend pnpm run cli:prod <command-name> [options]
```

The examples below use the native `pnpm run cli` form for brevity - swap in
`pnpm run cli:prod` (or `docker exec -it yew-backend pnpm run cli:prod`) if
you're running against the containerized backend. **`pnpm run cli`
(unqualified) does not work inside the container** - it runs via `ts-node`
against `src/cli/cli.ts`, and the Dockerfile deletes `src/` after building.
Confirmed by hitting this directly: it fails completely silently (exit 1,
zero output) rather than with a clear error.

## Commands

### `user:create`

```bash
pnpm run cli user:create --email="you@example.com" --name="Your Name"
```

Prompts for a password (masked). Fails if the email already exists.

### `user:update-password`

```bash
pnpm run cli user:update-password --email="you@example.com"
```

Prompts for and confirms a new password. Use `--id` instead of `--email` if
you have the user ID.

### `user-integration:create`

```bash
pnpm run cli user-integration:create --email="you@example.com" --domain="hello-world"
```

Needs `--email` or `--user-id`, plus `--domain`. The integration goes in the
organization given by `--organization=<id>`, or else the one the user joined
first. It saves empty credentials
and config, so it only suits integrations that need none, like
`hello-world`. For linking
`crawler` or `ftp` with real credentials, prefer
`ai/skills/client-cli/SKILL.md`'s `user-integration-create-one`, which walks
the target integration's actual manifest fields interactively.

### `organization:set-owner`

```bash
pnpm run cli organization:set-owner --organization=<org-id> --email="you@example.com"
```

Recovery for when nobody can reach an organization's owner. Makes the
account the owner, adding it to the organization first if it isn't a
member. Use `--id` instead of `--email` if you have the user ID. It skips the
API's owner-only rule, since running it on the server is the proof of
authority.

### `opensearch:ping`

```bash
pnpm run cli opensearch:ping
```

Checks the backend can reach OpenSearch and prints the cluster name, status
and node count.

## db-reset

Wipe the local Postgres volume and start clean. Both flows use the
repo-root compose file, so run this from the repo root:

```bash
# Native dev flow (Postgres only)
docker compose down -v
docker compose up -d postgres

# Containerized flow
docker compose down -v
docker compose up -d
```

`down -v` removes the named volume (`postgres`) -
**this deletes all synced content and user accounts**. TypeORM
`synchronize` is off in every environment (`backend/src/app.module.ts`), so
nothing recreates the tables for you. In the native flow, run the migrations
again from `backend/`:

```bash
pnpm run migration-pg:run
pnpm run migration-opensearch:run
```

The backend container runs both itself on start (the `CMD` in
`backend/Dockerfile`, unless `SKIP_MIGRATIONS=true`). Then recreate a user
(`user:create`) and re-link integrations.

### Other Migration Commands

```bash
pnpm run migration-pg:show    # list applied/pending migrations
pnpm run migration-pg:revert  # roll back the last migration
pnpm run migration-opensearch:show
pnpm run migration-opensearch:revert
```

## Notes

- These commands have no auth - only run them against a backend you control.
- Observability is force-disabled for all CLI commands
  (`backend/src/cli/cli.ts` sets `LOGGING_ENABLED`/`TRACING_ENABLED`/
  `METRICS_ENABLED` to `false`), so CLI runs don't depend on Loki/Tempo.
