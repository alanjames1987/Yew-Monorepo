---
name: backend-admin-cli
description: Use when you need to administer a local Yew Search backend directly - create/reset a user, create a test integration, or wipe and recreate the local database. Wraps the backend's built-in `pnpm run cli` commands and the infra docker-compose reset recipe.
---

# Skill: Backend Admin CLI

Two different CLIs exist in this repo - don't confuse them:

| | This skill (`pnpm run cli`) | `ai/skills/client-cli/SKILL.md` (`yew`) |
|---|---|---|
| Runs | Inside the backend process/container | Anywhere, over HTTP |
| Talks to | Postgres directly | The backend's HTTP API |
| Auth | None - has direct DB access | Real session, like a browser |
| Purpose | Local admin/bootstrapping | Simulating a real API client |

Full reference: `docs/docs/backend/cli/list-of-commands.md`. This skill
covers the commands and reset recipe most relevant to the agentic loop.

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
zero output) rather than with a clear error - see
`docs/docs/backend/cli/list-of-commands.md`'s Troubleshooting section if
you ever see that again from a *different* cause.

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
pnpm run cli user-integration:create
```

Creates a test `hello-world` integration with no options. For linking
`crawler` or `ftp` with real credentials, prefer
`ai/skills/client-cli/SKILL.md`'s `user-integration-create-one`, which walks
the target integration's actual manifest fields interactively.

## db-reset

Wipe the local Postgres/Redis volumes and start clean. Run from wherever
the compose file that owns the data lives:

```bash
# Native dev flow (infra-only compose)
cd infra/docker
docker compose down -v
docker compose up -d

# Fully containerized flow (repo-root compose)
cd /path/to/repo/root
docker compose down -v
docker compose up -d
```

`down -v` removes the named volumes (`postgres-data`, `redis-data`) -
**this deletes all synced content and user accounts**. After it comes back
up, TypeORM's `synchronize: true` (local dev only) recreates all tables
automatically - no migration commands needed. Recreate a user
(`user:create`) and re-link integrations afterward.

### Migrations (prod-like environments only)

Local dev relies on TypeORM `synchronize` instead of migrations. These only
matter if you're working against a non-synchronize (prod-like) database:

```bash
pnpm run migration-pg:show    # list applied/pending migrations
pnpm run migration-pg:run     # apply pending migrations
pnpm run migration-pg:revert  # roll back the last migration
```

## Notes

- These commands have no auth - only run them against a backend you control.
- Observability is force-disabled for all CLI commands
  (`backend/src/cli/cli.ts` sets `LOGGING_ENABLED`/`TRACING_ENABLED`/
  `METRICS_ENABLED` to `false`), so CLI runs don't depend on Loki/Tempo.
