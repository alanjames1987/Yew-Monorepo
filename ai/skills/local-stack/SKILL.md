---
name: local-stack
description: Use when you need to bring up the Canknowpy stack locally to work on a task - start Postgres/backend/frontend, confirm everything is actually healthy, and know which flow to use. Covers both the native dev flow and the containerized repo-root compose flow, and wiping the local database to start clean.
---

# Skill: Local Stack

Two ways to run the stack locally. Pick based on what you're doing.

| | Native dev flow | Fully containerized flow |
|---|---|---|
| Command | `docker compose up -d postgres` + `pnpm run start:dev`/`pnpm run dev` | `docker compose up -d` (repo root) |
| Backend/frontend run | Natively on the host | As Docker containers |
| Reload on code change | Instant (watch mode) | Requires rebuild - slow |
| Use for | Active iteration on a task | Running the app as containers (doesn't start a working backend yet, see below) |

Full walkthrough for both: `docs/developer-docs/getting-started/local-deployment.md`
(native flow is the main body of that guide; the containerized flow is its
"Containerized Stack: Repo-Root Docker Compose" section at the bottom).

Neither flow starts OpenSearch or Hatchet. The backend needs both: without
OpenSearch the OpenSearch migrations fail and search errors, and without
Hatchet no integration tasks run. Bring your own and point `backend/.env` at
them (the guide's "Known gap" note covers this).

## Native dev flow (default for active iteration)

```bash
# 1. Postgres (repo root), plus your own OpenSearch and Hatchet
docker compose up -d postgres
docker compose ps   # expect postgres "running"

# 2. Backend (separate terminal, stays running - tail its stdout while you work)
cd backend
cp .env.example .env   # first time only; then set INTEGRATIONS_ENABLED=true
pnpm install            # first time only
pnpm run migration-pg:run          # first time, and after pulling new migrations
pnpm run migration-opensearch:run
pnpm run start:dev

# 3. Frontend (separate terminal)
cd frontend
pnpm install   # first time only
pnpm run dev
```

Backend serves on `http://localhost:8443`, frontend on `http://localhost:5173`.

## Containerized flow

```bash
cp .env.example .env   # repo root, first time only
docker compose up -d   # repo root
docker compose ps      # expect postgres, canknowpy-backend, canknowpy-frontend
```

Backend serves on `http://localhost:8443`, frontend on `http://localhost:3000`.

Known issue: this flow doesn't start a working backend yet. The backend
container runs the OpenSearch migrations before it starts, and there's no
OpenSearch service in the root compose, so it fails. Use the native flow
for real work.

To watch logs in this flow: `docker compose logs -f canknowpy-backend` (see
`ai/skills/tail-logs/SKILL.md` for more on this).

## Confirming the stack is actually healthy

Don't just trust that the processes started - verify, using
`ai/skills/client-cli/SKILL.md`'s `canknowpy` tool:

```bash
canknowpy health --url=http://localhost:8443          # expect "status": "healthy"
canknowpy health-status --url=http://localhost:8443   # needs a session; Postgres and OpenSearch healthy
```

If either fails, check the backend's own stdout/logs first (see
`ai/skills/tail-logs/SKILL.md`) - connection errors to Postgres
usually say exactly which host/port failed.

## Tearing down / resetting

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
`backend/Dockerfile`, unless `SKIP_MIGRATIONS=true`). Then sign up again on
the app's first-run sign-up page and re-add integrations.

Other migration commands:

```bash
pnpm run migration-pg:show    # list applied/pending migrations
pnpm run migration-pg:revert  # roll back the last migration
pnpm run migration-opensearch:show
pnpm run migration-opensearch:revert
```
