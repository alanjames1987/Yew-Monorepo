# Local Development Setup

This guide walks you through running Yew Search on your local machine.
It is written for a developer who wants to get the app running quickly
without needing a homelab, a server, or any cloud accounts.

For a printable progress checklist see [Local Deployment Checklist](local-deployment-checklist).

> **Want to actually self-host Yew Search on your own hardware**, not just
> run it locally for development? See [Server Deployment](/docs/getting-started/server-deployment)'s
> Homelab section instead - it uses a different, Elasticsearch-included
> compose file (`infra/homelab/docker-compose.yaml`). Everything below,
> including the "Fully Offline" one-command flow, is for local development
> and has no Elasticsearch at all.

---

## What You Will End Up With

By the end of this guide you will have:

- The backend API running at `http://localhost:8443`
- The frontend running at `http://localhost:5173`
- A user account you can log in with
- The `hello-world` integration running so you can see the full polling and search pipeline working

You will **not** have Gmail or any real OAuth integration working. That requires a
publicly-accessible callback URL and is covered at the bottom of this guide.

> **Just want the whole stack running with one command, fully offline?**
> Skip to [Fully Offline: One-Command Docker Compose](#fully-offline-one-command-docker-compose)
> at the bottom of this guide instead. This step-by-step walkthrough below is
> for active backend/frontend development with fast reload.

---

## What Gets Deployed

Four things run locally. Two are managed by Docker Compose, two run natively via Node.

| Component | How it runs | Port | What it does |
|---|---|---|---|
| PostgreSQL | Docker Compose | 5432 | Primary database - stores users, integrations, and all synced content |
| Redis | Docker Compose | 6379 | Session store and Bull task queue for the integration polling system |
| NestJS backend | `pnpm run start:dev` | 8443 | REST API, polling scheduler, OAuth handling, search |
| Svelte frontend | `pnpm run dev` | 5173 | Browser UI - login, search, integration management |

**Docker Compose** (`infra/docker/docker-compose.yaml`) starts and manages PostgreSQL
and Redis. Data is persisted in named Docker volumes so it survives container restarts.
(There is also a repo-root `docker-compose.yaml` that containerizes the backend and
frontend too, for running the entire application with one command - see
[Fully Offline: One-Command Docker Compose](#fully-offline-one-command-docker-compose).)

**The backend** runs natively (not in Docker) so you get fast TypeScript watch-mode
reloading. It connects to PostgreSQL and Redis on localhost. On first boot it
auto-creates all database tables - no migration commands needed.

**The frontend** is a Svelte SPA served by Vite's dev server. It talks directly to
the backend at `http://localhost:8443`. The backend URL is injected at startup via
`frontend/public/config.js`.

**The hello-world integration** is what stands in for OAuth integrations locally.
It runs inside the backend process, generates dummy content every polling cycle,
and proves the full pipeline works: scheduler → Redis queue → worker → PostgreSQL → search.

---

## Prerequisites

Install these before you start. If you already have them, skip ahead.

- **Node.js 20** - check with `node --version`
- **pnpm** - install with `npm install -g pnpm`, then check with `pnpm --version`
- **Docker** - used to run Postgres and Redis via Docker Compose. Check with `docker --version`

---

## Step 1 - Start PostgreSQL and Redis

The backend requires both of these. `infra/docker/docker-compose.yaml` defines
both services with credentials that match the default `.env.example` values.

From the `infra/docker/` directory, run:

```bash
docker compose up -d
```

Verify both containers are running:

```bash
docker compose ps
```

You should see `yew-postgres` and `yew-redis` listed with status `running`.

---

## Step 2 - Configure the Backend

The `docker compose up -d` command in Step 1 already ran from `backend/`. Stay there.

Copy the example environment file:

```bash
cp .env.example .env
```

Open `.env` in your editor. The default values already match the Docker containers
you just started, so you only need to make two changes:

**Change 1** - Enable integrations so the polling system runs:

```
INTEGRATIONS_ENABLED=true
```

**Change 2** - Make sure CORS allows the Vite dev server port:

```
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Everything else in `.env` can stay as-is for local development. You do not need
to fill in `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` for this guide.

---

## Step 3 - Install Backend Dependencies

Still inside `backend/`:

```bash
pnpm install
```

This installs dependencies for the main API and all integrations. It will take a
minute or two the first time.

---

## Step 4 - Run Migrations

`synchronize` is disabled for every environment, including local development -
migrations are the only schema-management mechanism, the same as production.
Run them once before starting the backend for the first time:

```bash
pnpm run migration-pg:run
pnpm run migration-opensearch:run
```

## Step 5 - Start the Backend

```bash
pnpm run start:dev
```

This starts NestJS in watch mode. It will recompile and restart automatically
whenever you change a source file.

Watch the terminal output. A successful start looks like this near the end:

```
[NestApplication] Nest application successfully started
```

Leave this terminal running. Open a new terminal for the next steps.

**Check the API is up:**

```bash
curl http://localhost:8443
```

You should get a JSON response (even just `{}` is fine).

Then open `http://localhost:8443/docs` in your browser to confirm the Swagger UI loads.

---

## Step 6 - Create Your User Account

The app has no registration page. Users are created through the CLI. Run this from
inside the `backend/` directory:

```bash
pnpm run cli user:create --email="you@example.com" --name="Your Name"
```

The CLI will prompt you for a password. Type it (nothing will appear on screen -
that is normal) and press Enter.

You should see:

```
✓ User created successfully
  ID: ...
  Email: you@example.com
  Name: Your Name
```

For all available CLI commands see [List of CLI Commands](/docs/backend/cli/list-of-commands).

---

## Step 7 - Set up the Frontend

Open a new terminal and navigate to the frontend:

```bash
cd frontend
pnpm install
```

**The backend URL is already configured.** The file `frontend/public/config.js`
already exists in the repo and points to the correct local backend address:

```js
window.APP_CONFIG = {
  BACKEND_URL: 'http://localhost:8443',
};
```

You do not need to create or edit this file. Vite serves files from `public/`
automatically during development.

---

## Step 8 - Start the Frontend

```bash
pnpm run dev
```

Vite will start on port 5173. Open `http://localhost:5173` in your browser.

> **If you see a "Blocked host" error in the browser:** This is caused by
> `allowedHosts` in `frontend/vite.config.ts` being set to a production hostname.
> To fix it, open `vite.config.ts` and change:
>
> ```ts
> allowedHosts: ['app-dev.yewsearch.com'],
> ```
>
> to:
>
> ```ts
> allowedHosts: ['app-dev.yewsearch.com', 'localhost'],
> ```

You should see the login page.

---

## Step 9 - Log In

On the login page at `http://localhost:5173`, enter the email and password you
used in Step 6.

After a successful login you will be redirected to the search page. The search
bar will be empty because no content has been synced yet. That is expected -
you will fix that in the next step.

---

## Step 10 - Connect an Integration (no OAuth required)

The app ships with a `hello-world` integration. It requires no credentials,
no OAuth, and no external services. It simply generates small text records
every time the polling system runs. It is perfect for confirming that the full
pipeline - scheduling, task queue, content storage, and search - all work
correctly.

Link it to your user account using the CLI. From the `backend/` directory:

```bash
pnpm run cli user-integration:create \
  --email="you@example.com" \
  --domain="hello-world"
```

You should see:

```
✓ User integration created successfully
  Integration ID: ...
  Domain: hello-world
  Status: active
  Sync Status: active
  Next Sync: <timestamp>
```

**What happens next:**

The polling scheduler runs every minute. Within 60 seconds it will:
1. Pick up the `hello-world` integration because its `nextSyncAt` is in the past
2. Push a `start` task onto the Redis-backed Bull queue
3. A worker will execute the task, generate content, and save it to PostgreSQL

After about a minute, go to the search page and search for `hello`. You should
see results appear.

---

## What to Check if Something is Not Working

### Backend will not start

- Are Postgres and Redis running? `cd infra/docker && docker compose ps`
- Did you copy `.env.example` to `.env`? Check with `ls -la backend/.env`
- Look at the error in the terminal - TypeORM connection errors usually say
  "Connection refused" and tell you exactly which host/port it tried

### Login fails with a network error

- Is the backend running? Try `curl http://localhost:8443`
- Check that `CORS_ORIGINS` in `backend/.env` includes `http://localhost:5173`
- Restart the backend after changing `.env`

### Login fails with "invalid credentials"

- Re-run the `user:create` CLI command - it will tell you if the user already exists
- Use `pnpm run cli user:update-password --email="you@example.com"` to reset your password

### No search results after connecting hello-world

- Wait a full minute - the scheduler only runs every 60 seconds
- Check the backend terminal for log lines mentioning `PollingScheduler` and `hello-world`
- Verify `INTEGRATIONS_ENABLED=true` is set in `backend/.env`
- Restart the backend after changing `.env`

### Stopping and restarting

If you stop the backend and start it again later, the database tables will still
be there - migrations only run once (tracked in their own migrations table) and
don't wipe existing data. Your user account and any synced content will persist
across container restarts because data is stored in named Docker volumes.

To stop the containers:

```bash
cd infra/docker
docker compose stop
```

To start them again:

```bash
cd infra/docker
docker compose start
```

To wipe everything and start completely fresh (this deletes all database data):

```bash
cd infra/docker
docker compose down -v
docker compose up -d
```

See also the `db-reset` recipe in `ai/skills/backend-admin-cli/SKILL.md`.

---

## What does not work locally

### OAuth integrations (Gmail, Slack, etc.)

OAuth integrations only load at all when `OFFLINE_MODE` is not `true` (see
[Fully Offline](#fully-offline-one-command-docker-compose) below) - with
`OFFLINE_MODE=true`, gmail and any future OAuth integration (manifest
`authType: "oauth"`) is excluded from the integration catalog entirely, so
there is nothing to click. With `OFFLINE_MODE=false` (the default for the
native `pnpm run start:dev` flow in this guide), OAuth integrations do load
but still can't complete the flow locally, for the reason below.

OAuth requires a publicly-accessible callback URL. When you click "Connect Gmail",
Google sends the user back to a URL like `http://localhost:8443/v1/user-integration/oauth/gmail/callback`.
Google will refuse to redirect to a localhost address for security reasons.

**To test OAuth locally you have two options:**

**Option A - Use ngrok (quickest)**

1. Install ngrok: `brew install ngrok` or download from ngrok.com
2. Expose your local backend: `ngrok http 8443`
3. Copy the HTTPS URL ngrok gives you, e.g. `https://abc123.ngrok.io`
4. Update `backend/.env`:
   ```
   OAUTH_REDIRECT_BASE_URL=https://abc123.ngrok.io
   BACKEND_URL=https://abc123.ngrok.io
   CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
   GOOGLE_CLIENT_ID=your_client_id_here
   GOOGLE_CLIENT_SECRET=your_client_secret_here
   ```
5. In your Google Cloud Console, add `https://abc123.ngrok.io/v1/user-integration/oauth/gmail/callback`
   as an authorized redirect URI
6. Restart the backend

Note: the ngrok URL changes every time you restart ngrok (unless you have a paid plan).

**Option B - Skip OAuth entirely for local dev**

Use the `hello-world` integration (Step 10) to verify the full pipeline works.
Use the real OAuth integrations only in a deployed environment where you have a
stable public URL.

### Observability (Loki, Tempo, Prometheus)

The backend is configured with `LOGGING_ENABLED=true` by default, but this only
does anything if Loki is actually running. If it is not, the backend will log
to the console instead and continue working normally. Tracing and metrics are
disabled by default (`TRACING_ENABLED=false`, `METRICS_ENABLED=false`) so
nothing breaks without them.

If you want to run the full observability stack locally, see
[Observability](/dev/observability/) for a Docker Compose setup with Loki,
Tempo, Prometheus, and Grafana.

---

## Daily workflow (once set up)

Once everything is set up, here is how to start it each day:

```bash
# Start infrastructure (if not already running)
cd infra/docker && docker compose start

# Terminal 1 - backend
cd backend
pnpm run start:dev

# Terminal 2 - frontend
cd frontend
pnpm run dev
```

Open `http://localhost:5173`.

---

## Verifying the environment with lab scripts

Once the backend is running, use the scripts in `lab/alan/` to confirm each layer of the stack is reachable and working. These scripts are the approved way to verify connectivity - do not test by clicking through the UI.

### Check service connectivity

Confirms that Postgres, Redis, and other services are reachable from your machine:

```bash
cd lab/alan/testing-connection
npm install
node postgres.js
node redis.js
```

### Check the queue

Confirms that Bull can enqueue and process jobs via Redis:

```bash
cd lab/alan/testing-queuing
npm install
npm run test:combined
```

You should see jobs added, processed, and a final success rate in the output.

### Check logging

Confirms that structured log output is flowing correctly from the backend:

```bash
cd lab/alan/testing-logging
npm install
node index.js
```

If all three pass, your local environment is fully operational. See [Testing](/dev/testing/) for the full testing philosophy and how to write your own lab scripts.

---

## Fully Offline: One-Command Docker Compose

Everything above runs the backend and frontend natively for fast reload
during active development. If you instead want the entire application -
Postgres, Redis, backend, and frontend - running as containers with a
single command and no external network access required, use the repo-root
`docker-compose.yaml`:

```bash
cp .env.example .env
docker compose up -d
```

This brings up all four services on the shared `yew` Docker network:

| Service | Container | Port |
|---|---|---|
| PostgreSQL | `yew-postgres` | 5432 |
| Redis | `yew-redis` | 6379 |
| Backend | `yew-backend` | 8443 |
| Frontend | `yew-frontend` | 3000 |

Backend container config lives in `backend/.env.docker-compose`, and
frontend config lives in `frontend/.env.docker-compose` - edit those
directly rather than the root `.env` (which only covers the Postgres/Redis
credentials shared by the root compose invocation).

**`OFFLINE_MODE=true` by default** in `backend/.env.docker-compose` - only
credential-based integrations (`crawler`, `ftp`, `hello-world`) are loaded;
OAuth-based integrations like `gmail` are excluded entirely, since there is
no reachable external callback URL in this mode. Set it to `false` if this
deployment does have internet access and you want OAuth integrations
available too.

Because the backend rebuilds a Docker image on every code change, this flow
is slower to iterate against than the native `pnpm run start:dev` flow
above - use it to verify the whole app runs correctly as it would be
deployed, not as your primary edit-save-reload loop.

Bring individual layers up on their own too, matching the same pattern as
the native flow:

```bash
# Infra only (same as Step 1 above)
docker compose -f infra/docker/docker-compose.yaml up -d

# Infra + backend (no frontend container)
docker compose -f infra/docker/docker-compose.yaml -f backend/docker-compose.yaml up -d
```

See `ai/skills/local-stack/SKILL.md` for the day-to-day recipe an agent
uses to bring this stack up, check it's healthy, and tail logs, and
`plans/root-deployment.yaml` for the full layered compose design.
