# Task Backfill

One-off script to mirror the tasks **currently** in the Bull `task-runner` queue
into the Postgres `user_integration_content_task` table. The live mirror (`TaskMirrorService`) only
captures jobs that emit a Bull lifecycle event after it starts, so jobs already
sitting in `waiting` at deploy time don't appear until they're picked up. This
backfills that gap.

**Idempotent.** A job is inserted only if no non-terminal (`queued`/`active`)
row already exists for its `bullJobId` — the same correlation key the live mirror
uses. Safe to run any time and as often as you like; it only fills gaps and
coexists with the running mirror. Credentials/config/syncState are stripped
before persisting.

## How it connects

Direct Redis + Postgres (not the HTTP API). Reads the same env vars the backend
uses: `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD`/`REDIS_DB` and
`POSTGRES_URL`/`POSTGRES_PORT`/`POSTGRES_USERNAME`/`POSTGRES_PASSWORD`/`POSTGRES_DB`.

## Running against production

Neither prod Redis nor Postgres publishes a convenient host port, and the
backend container already has `bull`, `pg`, the env, and network access — so the
simplest path is to run it inside that container:

```bash
# copy the script into the backend container (so require() resolves its node_modules)
ssh brain.lan "docker exec -i yew-backend-prod sh -c 'cat > /app/backend/backfill.js'" < backfill.js

# dry run first (counts only, no writes)
ssh brain.lan "docker exec -w /app/backend yew-backend-prod node backfill.js --dry-run"

# real run
ssh brain.lan "docker exec -w /app/backend yew-backend-prod node backfill.js"

# clean up the temp file
ssh brain.lan "docker exec yew-backend-prod rm -f /app/backend/backfill.js"
```

## Flags

- `--dry-run` — scan and report counts, write nothing
- `--page=N` — queue page size (default 500)

## Running locally (dev)

```bash
npm install
# with the repo .env (REDIS_* / POSTGRES_* pointing at local services) sourced:
node backfill.js --dry-run
```
