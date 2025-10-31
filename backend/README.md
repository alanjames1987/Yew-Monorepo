<h1 align="center">

Yew Search API

</h1>

## About

This is the backend API for the Yew Search Monorepo.

The backend provides all core services for Yew, including authentication, data management, and integration handling.

### Integrations

Integrations are modular components that live inside src/integration/*.
Each integration is an independent Node package with its own package.json, node_modules, and build pipeline.

The system is designed so that integrations can later be uploaded or developed externally, similar to how n8n handles plugins.

## Installation

Install all dependencies using pnpm workspaces:

```bash
$ pnpm install
```

This installs dependencies for:
- The main API
- All integrations under src/integration/*

## Building the App

Build all workspaces (API + integrations)

```bash
$ pnpm -r build
```

Build only integrations

```bash
$ pnpm -r --filter "./src/integration/*" build
```

### Build a Specific Integration

```bash
$ pnpm --filter hello-world-integration build
```

Each integration outputs compiled JavaScript into its own dist/ folder,
for example: src/integration/hello-world/dist/main.js.

## Running the Backend

### Watch Mode

```bash
$ pnpm run start:dev
```

*Runs the NestJS API in watch mode (ts-node-dev) and automatically reloads on file changes.*

### Development Mode

```bash
$ pnpm run start
```

*Builds and runs the app from compiled sources (dist/).*

### Production Mode

```bash
$ pnpm run start:prod
```

*Runs the app in production mode, assuming everything is already compiled.*

## Integrations at Runtime

When the API starts, it automatically:
- Scans src/integration/*
- Loads any built integrations from their dist/main.js
- Executes each integration’s exported plugin.register(app) method

Each integration maintains its own dependencies and can be added or removed without touching the main app.

## Testing

### unit tests

```bash
$ pnpm run test
```

### e2e tests

```bash
$ pnpm run test:e2e
```

### Notes

All workspace packages share the same lockfile via pnpm workspaces.

Each integration is compiled independently but can still use shared TypeScript types from the main repo.

## Future Plans

### Phase 1 — Development Mode (Monorepo)

**Goal**: We (the platform devs) write integrations in-repo, build/test them locally.

- Keep /src/integration/* as independent PNPM workspaces.
- Each integration exports a default IntegrationFactory (or Nest module).
- Loader uses require.resolve(..., { paths: [integrationRoot] }) (as in the previous message).

*This gets you to a working local system.*

### Phase 2 — Plugin Discovery by Convention

**Goal**: When we develop to allow uploads we will introduce two plugin discovery sources:

- Internal registry (monorepo) → /src/integration/*
- External plugin directory → ~/.yew/plugins or /var/lib/yew/plugins
- The integration loader loader scans both locations

### Phase 3 — Uploaded Plugins (Runtime Installation)

**Goal**: Allow users to upload integrations

- Accept a .tgz or .zip containing a valid package.json and compiled dist/main.js.
- Extract it into a dedicated plugin directory, e.g. /var/lib/yew/plugins/my-awesome-integration.
- Run `pnpm install --prod --ignore-workspace` inside that directory to install its own dependencies.

> Note: We can do this with a Node child process (execa('pnpm', ['install', '--prod', '--ignore-workspace'], { cwd: pluginPath })).

The next time the app loads (or immediately via reload) the loader detects the uploaded integration and requires it.
