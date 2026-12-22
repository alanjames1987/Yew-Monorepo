# Local Development Setup

This guide walks you through running Yew Search on your local machine for development. It doesn't need a homelab, a server, or any cloud accounts.

For a printable progress checklist see [Local Deployment Checklist](local-deployment-checklist).

> **Want to self-host Yew Search on your own hardware**, not run it locally for development? See [Install With Docker](/homelab/installation/docker) instead. Its compose file includes all five containers the app needs: postgres, opensearch, hatchet, backend and frontend.

---

## What You Will End Up With

By the end of this guide you will have:

- The backend API running at `http://localhost:8443`
- The frontend running at `http://localhost:5173`
- A user account you can log in with
- The `hello-world` integration running so you can see the full polling and search pipeline working

You will **not** have Gmail or any other OAuth integration working. Those need the provider's OAuth app credentials, and are covered at the bottom of this guide.

---

## What Gets Deployed

Five things run locally. Three are backing services, two run natively via Node.

| Component | How it runs | Port | What it does |
|---|---|---|---|
| PostgreSQL | Docker Compose (repo-root `docker-compose.yaml`) | 5432 | Primary database, stores users, integrations, and all synced content |
| OpenSearch | You provide it, see the note below | 9200 | Search indexes; every search queries OpenSearch |
| Hatchet | You provide it, see the note below | set by `HATCHET_CLIENT_HOST_PORT` | Task queue that runs integration syncs |
| NestJS backend | `pnpm run start:dev` | 8443 | REST API, polling scheduler, OAuth handling, search |
| Svelte frontend | `pnpm run dev` | 5173 | Browser UI: login, search, integration management |

**Docker Compose** (the `postgres` service in the repo-root `docker-compose.yaml`) starts and manages PostgreSQL. Data is persisted in a named Docker volume so it survives container restarts.

> **Known gap:** the repo-root `docker-compose.yaml` does not include OpenSearch or Hatchet, and there is no documented local recipe for them yet. Without OpenSearch the OpenSearch migrations in Step 4 fail and search returns errors. Without Hatchet the backend starts but logs `Task runner worker failed to start`, and no integration tasks run, so Step 10 produces no content. The compose file in [Install With Docker](/homelab/installation/docker) shows how both services are configured, and that page walks through the one-time `HATCHET_CLIENT_TOKEN` step.

**The backend** runs natively (not in Docker) so you get fast TypeScript watch-mode reloading. It connects to PostgreSQL, OpenSearch and Hatchet using the settings in `backend/.env`. The schema is created by migrations, see Step 4.

**The frontend** is a Svelte SPA served by Vite's dev server. It talks directly to the backend at `http://localhost:8443`. The backend URL is set in `frontend/public/config.js`, which you create in Step 7.

**The hello-world integration** is what stands in for OAuth integrations locally. It runs inside the backend process, generates dummy content every polling cycle, and proves the full pipeline works: scheduler → Hatchet → worker → PostgreSQL → OpenSearch → search.

---

## Prerequisites

Install these before you start. If you already have them, skip ahead.

- **Node.js 24** - check with `node --version`
- **pnpm** - install with `npm install -g pnpm`, then check with `pnpm --version`
- **Docker** - used to run Postgres via Docker Compose. Check with `docker --version`
- **OpenSearch and Hatchet** - see the known gap note above

---

## Step 1 - Start PostgreSQL

The repo-root `docker-compose.yaml` has a `postgres` service with credentials that match the default `.env.example` values.

From the repo root, start just that service:

```bash
docker compose up -d postgres
```

Verify the container is running:

```bash
docker compose ps
```

You should see `postgres` listed with status `running`.

Also make sure OpenSearch is reachable on `localhost:9200` and Hatchet is running before you continue.

---

## Step 2 - Configure the Backend

Go to the `backend/` directory and copy the example environment file:

```bash
cd backend
cp .env.example .env
```

Open `.env` in your editor. The Postgres and OpenSearch defaults (`localhost:5432`, `localhost:9200`) match the containers above. Make these changes:

**Change 1** - Enable integrations so the polling system runs:

```
INTEGRATIONS_ENABLED=true
```

**Change 2** - Add the Hatchet connection settings. `.env.example` doesn't include them, so add all four:

```
HATCHET_CLIENT_TOKEN=<token from your Hatchet instance>
HATCHET_CLIENT_HOST_PORT=<host:port of Hatchet's gRPC endpoint>
HATCHET_CLIENT_TLS_STRATEGY=none
HATCHET_CLIENT_API_URL=<Hatchet's HTTP API URL>
```

**Check** - `CORS_ORIGINS` must allow the Vite dev server port. The default in `.env.example` already does:

```
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Everything else in `.env` can stay as-is for local development.

---

## Step 3 - Install Backend Dependencies

Still inside `backend/`:

```bash
pnpm install
```

This installs dependencies for the main API and all integrations. It will take a minute or two the first time.

---

## Step 4 - Run Migrations

`synchronize` is disabled for every environment, including local development. Migrations are the only schema-management mechanism, the same as production. Run both sets once before starting the backend for the first time:

```bash
pnpm run migration-pg:run
pnpm run migration-opensearch:run
```

The second command needs OpenSearch running on the host and port in `OPENSEARCH_HOST` / `OPENSEARCH_PORT`.

## Step 5 - Start the Backend

```bash
pnpm run start:dev
```

This starts NestJS in watch mode. It will recompile and restart automatically whenever you change a source file.

Watch the terminal output. A successful start looks like this near the end:

```
[NestApplication] Nest application successfully started
```

Leave this terminal running. Open a new terminal for the next steps.

**Check the API is up:**

```bash
curl http://localhost:8443
```

You should get a JSON response (even `{}` is fine).

Then open `http://localhost:8443/docs` in your browser to confirm the Swagger UI loads.

---

## Step 6 - Create Your User Account

Create your user through the CLI. Run this from inside the `backend/` directory:

```bash
pnpm run cli user:create --email="you@example.com" --name="Your Name"
```

The CLI will prompt you for a password. Type it (nothing will appear on screen, that is normal) and press Enter.

You should see:

```
✓ User created successfully
  ID: ...
  Email: you@example.com
  Name: Your Name
```

---

## Step 7 - Set up the Frontend

Open a new terminal, go to the frontend, install dependencies, and create the runtime config file from the example:

```bash
cd frontend
pnpm install
cp public/config.example.js public/config.js
```

`public/config.js` is gitignored. The example already points at the local backend:

```js
window.APP_CONFIG = {
  BACKEND_URL: 'http://localhost:8443',
};
```

Vite serves files from `public/` during development.

---

## Step 8 - Start the Frontend

```bash
pnpm run dev
```

Vite will start on port 5173. Open `http://localhost:5173` in your browser. You should see the login page.

---

## Step 9 - Log In

On the login page at `http://localhost:5173`, enter the email and password you used in Step 6.

After a successful login you will be redirected to the search page. The search bar will be empty because no content has been synced yet. That is expected, you will fix that in the next step.

---

## Step 10 - Connect an Integration (No OAuth Required)

The app ships with a `hello-world` integration. It requires no credentials, no OAuth, and no external services. It generates small text records every time the polling system runs, which confirms that the full pipeline (scheduling, task queue, content storage, and search) works.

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
  User: you@example.com (...)
  Domain: hello-world
  Sync Status: active
  Next Sync: <timestamp>
```

**What happens next:**

The polling scheduler runs every minute. Within 60 seconds it will:
1. Pick up the `hello-world` integration because its `nextSyncAt` is in the past
2. Queue a `start` task in Hatchet
3. A worker will execute the task, generate content, save it to PostgreSQL and index it into OpenSearch

After about a minute, go to the search page and search for `hello`. You should see results appear.

---

## What to Check If Something Is Not Working

### Backend Will Not Start

- Is Postgres running? `docker compose ps` from the repo root
- Did you copy `.env.example` to `.env`? Check with `ls -la backend/.env`
- Look at the error in the terminal. TypeORM connection errors usually say "Connection refused" and tell you exactly which host/port it tried

### Login Fails With a Network Error

- Is the backend running? Try `curl http://localhost:8443`
- Check that `CORS_ORIGINS` in `backend/.env` includes `http://localhost:5173`
- Check that `frontend/public/config.js` exists and points at `http://localhost:8443`
- Restart the backend after changing `.env`

### Login Fails With "Invalid Credentials"

- Re-run the `user:create` CLI command, it will tell you if the user already exists
- Use `pnpm run cli user:update-password --email="you@example.com"` to reset your password

### No Search Results After Connecting Hello-World

- Wait a full minute, the scheduler only runs every 60 seconds
- Check the backend terminal for `Task runner worker failed to start`; if you see it, the backend can't reach Hatchet
- Check the backend terminal for log lines mentioning `PollingScheduler` and `hello-world`
- Verify `INTEGRATIONS_ENABLED=true` is set in `backend/.env`
- Verify OpenSearch is running and that `pnpm run migration-opensearch:run` succeeded
- Restart the backend after changing `.env`

### Stopping and Restarting

If you stop the backend and start it again later, the database tables will still be there. Migrations only run once (tracked in their own migrations table) and don't wipe existing data. Your user account and any synced content will persist across container restarts because data is stored in named Docker volumes.

To stop Postgres, from the repo root:

```bash
docker compose stop postgres
```

To start it again:

```bash
docker compose start postgres
```

To wipe everything and start completely fresh (this deletes all database data, then you need to run the migrations from Step 4 again):

```bash
docker compose down -v
docker compose up -d postgres
```

See also the `db-reset` recipe in `ai/skills/backend-admin-cli/SKILL.md`.

---

## What Does Not Work Locally

### OAuth Integrations

The OAuth integrations (manifest `authType: "oauth"`) are Gmail, Google Calendar, Google Drive, Dropbox, Outlook, Microsoft Teams and Salesforce. They always load, but each one needs its provider's OAuth client ID and secret, which you paste in the app (**Integrations**, then **Configure Integration** next to the integration), and a redirect URI the provider accepts. See each integration's page under [Integrations](/homelab/integrations/browse-integrations) for the provider setup.

When you click "Connect Gmail", Google sends you back to a URL like `http://localhost:8443/v1/user-integration/oauth/gmail/callback`. Google accepts `http://localhost` redirect URIs for web OAuth clients, so for Google you can add that URI to your OAuth client and test on localhost. Other providers may insist on HTTPS, and you need a public URL anyway if you test from another device.

**If you need an HTTPS or public URL, you have two options:**

**Option A - Use ngrok**

1. Install ngrok: `brew install ngrok` or download from ngrok.com
2. Expose your local backend: `ngrok http 8443`
3. Copy the HTTPS URL ngrok gives you, e.g. `https://abc123.ngrok.io`
4. Update `backend/.env`:
   ```
   OAUTH_REDIRECT_BASE_URL=https://abc123.ngrok.io
   BACKEND_URL=https://abc123.ngrok.io
   CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
   ```
5. In your Google Cloud Console, add `https://abc123.ngrok.io/v1/user-integration/oauth/gmail/callback` as an authorized redirect URI
6. Restart the backend

Note: the ngrok URL changes every time you restart ngrok (unless you have a paid plan).

**Option B - Skip OAuth for Local Dev**

Use the `hello-world` integration (Step 10) to verify the full pipeline works. Use the real OAuth integrations only in a deployed environment where you have a stable public URL.

### Observability (Loki, Tempo, Prometheus)

`backend/.env.example` sets `LOGGING_ENABLED=true` with an empty `LOKI_URL`. With `LOKI_URL` empty the backend logs to the console only and skips the Loki push. Tracing and metrics are disabled by default (`TRACING_ENABLED=false`, `METRICS_ENABLED=false`) so nothing breaks without them.

If you want to run the full observability stack locally, see [Observability](/dev/observability/) for a Docker Compose setup with Loki, Tempo, Prometheus, and Grafana.

---

## Daily Workflow (Once Set Up)

Once everything is set up, here is how to start it each day:

```bash
# Start Postgres from the repo root (if not already running), plus your OpenSearch and Hatchet
docker compose start postgres

# Terminal 1 - backend
cd backend
pnpm run start:dev

# Terminal 2 - frontend
cd frontend
pnpm run dev
```

Open `http://localhost:5173`.

---

## Containerized Stack: Repo-Root Docker Compose

Everything above runs the backend and frontend natively for fast reload during development. The repo-root `docker-compose.yaml` can instead run the application as containers: Postgres, plus the backend and frontend from `backend/docker-compose.yaml` and `frontend/docker-compose.yaml`:

```bash
cp .env.example .env
docker compose up -d
```

> **Known issue:** this stack currently does not start a working backend. It has no OpenSearch or Hatchet service, but `backend/.env.docker-compose` points `OPENSEARCH_HOST` at a host named `opensearch`, and the backend container runs the OpenSearch migrations before it starts (`backend/Dockerfile` `CMD`). The migration can't connect, so the backend doesn't start. Use the native flow above, or the [homelab install](/homelab/installation/docker) to run the full stack in containers.

It defines these services on the shared `yew` Docker network:

| Service | Container | Port |
|---|---|---|
| PostgreSQL | `postgres` | 5432 |
| Backend | `yew-backend` | 8443 |
| Frontend | `yew-frontend` | 3000 |
| Tor proxy for the crawler | `yew-proxy` | none published |
| Headless browser for the crawler | `headless-crawler` | 3030 |

Backend container config is in `backend/.env.docker-compose`, and frontend config is in `frontend/.env.docker-compose`. Edit those directly rather than the root `.env`, which only covers the Postgres credentials shared by the root compose invocation.

To start only some services, name them, for example `docker compose up -d postgres` (Step 1 above).

See `ai/skills/local-stack/SKILL.md` for the recipe an agent uses to bring the stack up, check it's healthy, and tail logs.
