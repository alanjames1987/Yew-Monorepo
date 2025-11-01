<h1 align="center">

Yew Search Backend

</h1>

## About

This is the backend API for the Yew Search Monorepo.

The backend provides all core services for Yew, including authentication, data management, and integration handling.

### API

The API is built with NestJS and provides REST endpoints for all Yew Search functionality.

### Integrations

Integrations are modular components that live inside src/integration/*.
Each integration is an independent module that works with the main system.

## Installation

Install all dependencies using pnpm workspaces:

```bash
$ pnpm install
```

This installs dependencies for:
- The main API and all integrations.

**Future plans: In Phase 2 integrations will become fully independent and manage their own `package.json`.

## Running the APIs + Integrations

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

## Building the APIs + Integrations

Build all workspaces (API + integrations)

```bash
$ pnpm run build
```

*Runs the app in production mode, assuming everything is already compiled.*

## Integrations at Runtime

When the API starts, it automatically:
- Scans src/integration/*
- Loads any the integrations from their `src/main.ts`.
- Executes each integration’s exported plugin.register(app) method the gets back the Integration object.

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
