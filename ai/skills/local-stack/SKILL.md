---
name: local-stack
description: Use when you need to bring up the Yew Search stack locally to work on a task — start Postgres/Redis/backend/frontend, confirm everything is actually healthy, and know which flow to use. Covers both the native dev flow and the fully containerized offline flow.
---

# Skill: Local Stack

Two ways to run the stack locally. Pick based on what you're doing.

| | Native dev flow | Fully containerized flow |
|---|---|---|
| Command | `infra/docker` compose + `pnpm run start:dev`/`pnpm run dev` | `docker compose up -d` (repo root) |
| Backend/frontend run | Natively on the host | As Docker containers |
| Reload on code change | Instant (watch mode) | Requires rebuild — slow |
| Use for | Active iteration on a task | Verifying the whole app runs as it would be deployed, fully offline |

Full walkthrough for both: `docs/docs/getting-started/local-deployment.md`
(native flow is the main body of that guide; the containerized flow is its
"Fully Offline: One-Command Docker Compose" section at the bottom).

## Native dev flow (default for active iteration)

```bash
# 1. Infra
cd infra/docker
docker compose up -d
docker compose ps   # expect yew-postgres, yew-redis both "running"

# 2. Backend (separate terminal, stays running — tail its stdout while you work)
cd backend
cp .env.example .env   # first time only; then set INTEGRATIONS_ENABLED=true
pnpm install            # first time only
pnpm run start:dev

# 3. Frontend (separate terminal)
cd frontend
pnpm install   # first time only
pnpm run dev
```

Backend serves on `http://localhost:8443`, frontend on `http://localhost:5173`.

## Fully containerized / offline flow

```bash
cp .env.example .env   # repo root, first time only
docker compose up -d   # repo root
docker compose ps      # expect yew-postgres, yew-redis, yew-backend, yew-frontend
```

Backend serves on `http://localhost:8443`, frontend on `http://localhost:3000`.
`OFFLINE_MODE=true` by default (`backend/.env.docker-compose`) — only
`crawler`/`ftp`/`hello-world` integrations load.

To watch logs in this flow: `docker compose logs -f yew-backend` (see
`ai/skills/tail-logs/SKILL.md` for more on this).

## Confirming the stack is actually healthy

Don't just trust that the processes started — verify, using
`ai/skills/client-cli/SKILL.md`'s `yew` tool:

```bash
yew healthcheck --url=http://localhost:8443     # expect plain "OK"
yew databasecheck --url=http://localhost:8443   # expect postgresIsInitialized: true
```

If either fails, check the backend's own stdout/logs first (see
`ai/skills/tail-logs/SKILL.md`) — connection errors to Postgres/Redis
usually say exactly which host/port failed.

## Tearing down / resetting

See `ai/skills/backend-admin-cli/SKILL.md`'s `db-reset` section — same
`docker compose down -v` recipe applies to both flows, run from whichever
directory owns the compose file (`infra/docker/` or the repo root).
