<h1 align="center">

Yew Search Backend

</h1>

## About

This is the backend for Yew Search. It's a NestJS app that serves the REST API, runs the polling scheduler and integration task worker, and handles authentication, search and integrations.

### Integrations

Integrations live in `src/integration/*`. Each one has a `manifest.json` and a `src/main.ts` that exports an `integration` function returning the manifest and its Integration class. See `src/common/integration-loader/README.md` for how they're loaded.

## Prerequisites

The backend needs these running and configured in `backend/.env` (see `.env.example`):

- **PostgreSQL** - the primary database
- **OpenSearch** - search indexes
- **Hatchet** - the task queue that runs integration syncs

For a full local setup, follow the developer docs: [Local Development Setup](../docs/developer-docs/getting-started/local-deployment.md) ([online](https://docs.yewsearch.com/dev/getting-started/local-deployment)).

## Installation

```bash
$ pnpm install
```

The backend is a single package. Integration dependencies (such as `googleapis` and `basic-ftp`) are in `backend/package.json` alongside the API's.

## Migrations

Postgres migrations use TypeORM:

```bash
$ pnpm run migration-pg:run
$ pnpm run migration-pg:revert
$ pnpm run migration-pg:show
$ pnpm run migration-pg:generate
$ pnpm run migration-pg:create
```

OpenSearch migrations use the backend's own runner:

```bash
$ pnpm run migration-opensearch:run
$ pnpm run migration-opensearch:revert
$ pnpm run migration-opensearch:show
$ pnpm run migration-opensearch:create
```

Each `run`, `revert` and `show` script has a `:prod` variant that runs against the compiled `dist/` output.

## Running

### Watch Mode

```bash
$ pnpm run start:dev
```

Runs `nest start --watch` and reloads on file changes.

### Without Watch

```bash
$ pnpm run start
```

Compiles and runs the app once with `nest start`.

### Production Mode

```bash
$ pnpm run start:prod
```

Runs the already-compiled `dist/main` with Node.

### What the Process Runs

The `PURPOSE` environment variable decides what a process runs:

- **unset** (default) - the API and the integration task worker in one process
- **`api`** - the API side only: HTTP API, scheduling, result ingest and the internal worker API
- **`integration`** - only the integration task worker; no HTTP server and no database or OpenSearch connections, it reaches backend data through the internal worker API

## Building

```bash
$ pnpm run build
```

Runs a single `nest build`. `nest-cli.json` copies each integration's `.json` and `.png` assets into `dist/`.

## Integrations at Runtime

When the backend starts, `IntegrationLoaderService`:

- Scans `src/integration/*`
- Imports each integration's `src/main.ts` (or compiled `src/main.js`)
- Calls its `integration` function to get the manifest and Integration class
- Registers the integration under its manifest `domain`

Adding or removing an integration doesn't require changes to the main app.

## Testing

```bash
$ pnpm run test              # unit tests
$ pnpm run test:e2e          # end-to-end tests
$ pnpm run test:permission   # permission tests
```

## Linting

```bash
$ pnpm run lint
```
