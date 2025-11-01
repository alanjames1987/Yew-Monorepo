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
Each integration exports an `integration` function that returns a manifest and Integration class.

## Installation

Install all dependencies:

```bash
$ pnpm install
```

This installs dependencies for the main API and all integrations.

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
- Loads each integration's `integration` function from `src/main.ts`
- Calls the function to retrieve the manifest (domain, name, version, description, author, controlFlow) and Integration class
- Registers the Integration class with the system using the manifest metadata

Each integration can be added or removed without touching the main app.

## Testing

### unit tests

```bash
$ pnpm run test
```

### e2e tests

```bash
$ pnpm run test:e2e
```
