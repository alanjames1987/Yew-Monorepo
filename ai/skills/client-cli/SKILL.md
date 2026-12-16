---
name: client-cli
description: Use when you need to drive a running Yew Search backend over its HTTP API to inspect or manage data - authenticate, create/link a crawler or FTP integration, search, read synced content, or check the polling queue. Wraps lab/alan/client-cli.
---

# Skill: client-cli

Use `lab/alan/client-cli` (the `yew` command) to interact with a running
backend the same way a real API client would, instead of clicking through
the frontend or querying Postgres directly.

Full command reference: `lab/alan/client-cli/README.md` - read it for exact
flags before using any command not covered below. This skill only covers
the subset relevant to the offline agentic loop (crawler/ftp integrations,
inspecting content, debugging the queue).

## Setup (once per machine)

```bash
cd lab/alan/client-cli
npm install
npm link   # puts `yew` on PATH; without it, use `node bin/yew.js <command>`
```

## Core flow for this loop

1. **Authenticate** (prompts for password, saves session to
   `lab/alan/client-cli/session.json`, gitignored):

   ```bash
   yew auth --url=http://localhost:8443 --email=you@example.com
   ```

   If exactly one session is saved, `--url` can be omitted on later
   commands.

2. **Create/link a credential-based integration** (crawler or ftp - gmail
   needs a Google OAuth client and a reachable redirect URL). Credentials are gathered interactively from the
   integration's `manifest.json`:

   ```bash
   yew user-integration-create-one --domain=crawler
   yew user-integration-create-one --domain=ftp
   ```

3. **Inspect synced content** once the polling scheduler has run (every
   ~60s):

   ```bash
   yew user-integration-content-read-many --limit=20
   yew search --q="<term>"
   ```

4. **If content isn't appearing**, check the backend's health and its sync
   tasks. Tasks run on Hatchet and this CLI can't list them: use the
   **Tasks** page in the web app (`GET /v1/user-integration-content-task`)
   and the backend's logs.

   ```bash
   yew health          # GET /health: status, plus Postgres and OpenSearch checks
   yew health-status   # GET /health/status (needs a session): databases, integrations, hashed secrets
   ```

## Notes

- This is a separate tool from the backend's built-in admin CLI
  (`pnpm run cli ...`) - see `ai/skills/backend-admin-cli/SKILL.md` for
  that one. `client-cli` talks HTTP with a real session; the backend CLI
  talks to Postgres directly with no auth.
- `user-integration-delete-one` and `user-delete-one` are destructive -
  confirm before running them against data you care about.
- `session.json` holds live session cookies. Never print its contents or
  commit it.
