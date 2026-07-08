---
name: tail-logs
description: Use when you need to watch the Yew Search backend's console output live while iterating on a task — confirming a task ran, catching an error, or correlating a request across log lines. Covers both the native dev process and the containerized flow.
---

# Skill: Tail Logs

The backend logs structured messages to the console by default locally
(Loki is optional — see `docs/docs/observability/log.md`). Each line looks
like `moduleLogs.someCode: Human readable message`, plus context fields
(`requestId`, `traceId`, `userId`, etc.) when relevant.

## Native dev flow (`pnpm run start:dev`)

This process runs in the foreground and never exits on its own, so don't
block on it directly. Redirect its output to a file and tail that instead:

```bash
cd backend
pnpm run start:dev > /tmp/claude-*/*/scratchpad/backend.log 2>&1 &
# then, in the same or another turn:
tail -f /tmp/claude-*/*/scratchpad/backend.log
```

(Use this session's actual scratchpad path, not the literal glob above.)

To check on progress without blocking, poll instead of tailing forever:

```bash
tail -n 50 /path/to/scratchpad/backend.log
```

To find everything related to one request or one integration's poll cycle:

```bash
grep 'req_abc123' /path/to/scratchpad/backend.log
grep -i 'crawler\|ftp' /path/to/scratchpad/backend.log
grep 'PollingScheduler\|PollingProcessor' /path/to/scratchpad/backend.log
```

## Fully containerized flow (repo-root `docker compose up`)

```bash
docker compose logs -f yew-backend        # follow
docker compose logs --tail=100 yew-backend  # last 100 lines, no follow
docker compose logs yew-backend | grep 'req_abc123'
```

## What to look for

- **Task not running**: grep for `PollingScheduler` — should show a line
  roughly every 60s. If absent, check `INTEGRATIONS_ENABLED=true` is set.
- **Task failing**: grep for `errorWithContext` output or the integration's
  domain name — error logs include the stack trace inline.
- **Confirming an integration loaded** (relevant to offline mode): look for
  `integrationLoaderLogs.integrationLoadedSuccessfully` at startup, or
  `integrationLoaderLogs.integrationSkippedOfflineMode` if
  `OFFLINE_MODE=true` correctly excluded an OAuth integration.
- **Correlating a full request**: grab the `requestId` from any one line in
  the flow, then grep the whole log file for it — every log in that
  request's path shares it (see `docs/docs/observability/log.md`).

## Notes

- Don't rely on scrollback in a terminal you didn't start — always redirect
  to a file (native flow) or use `docker compose logs` (containerized flow)
  so output is greppable after the fact.
- Log level fallback: if `LOGGING_ENABLED=true` but Loki isn't running, the
  backend logs to console anyway and continues working — this is expected
  in local/offline setups, not an error to chase.
- **`LOGGING_ENABLED=false` silences everything, not just Loki.**
  Confirmed by reading `backend/src/common/logger/logger.service.ts`:
  `logWithContext`/`errorWithContext`/`warnWithContext` all return
  immediately when this flag is false, before any console output happens.
  If you see NestJS framework logs (`RoutesResolver`, `InstanceLoader`,
  etc.) but none of our own `xLogs.someCode: ...` lines, this is almost
  certainly why — check the flag before assuming something's broken. Both
  `backend/.env.docker-compose` and `backend/.env.example` should have
  `LOGGING_ENABLED=true` for local/offline dev; `LOKI_URL` empty makes the
  Loki push itself a safe no-op.
