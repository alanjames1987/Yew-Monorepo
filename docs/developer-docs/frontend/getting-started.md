# Getting Started

The frontend is a Svelte 5 single-page app in `frontend/`, built with Vite, styled with Tailwind CSS 4 and shadcn-svelte components, and routed with `svelte-spa-router` (hash routes such as `#/search`). It talks to the backend over HTTP with session cookies.

## Point It at a Backend

The app reads its backend address at runtime from `window.APP_CONFIG`, which `public/config.js` sets. Copy the example and edit it if your backend isn't on the default port:

```bash
cd frontend
cp public/config.example.js public/config.js
```

```javascript
window.APP_CONFIG = {
  BACKEND_URL: 'http://localhost:8443',
};
```

The backend listens on 8443 by default. `public/config.js` is gitignored. Without it, `src/lib/config.ts` falls back to `http://localhost:3000`. In the Docker image, `entrypoint.sh` writes `config.js` into `dist/` at container start from the `BACKEND_URL` environment variable.

## Run the Dev Server

```bash
cd frontend
pnpm install
pnpm dev
```

Vite serves the app on its default port, `http://localhost:5173`. Sign in with a user on the backend you pointed it at.

## Other Scripts

| Command | What It Does |
|---|---|
| `pnpm build` | Production build to `dist/` |
| `pnpm preview` | Serve the production build |
| `pnpm check` | Type-check with `svelte-check` |
| `pnpm format` / `pnpm format:check` | Prettier |
| `pnpm test` | Playwright end-to-end tests |

## Playwright Tests

The tests in `frontend/test/` drive the production build in Chromium. `pnpm test` builds the app and serves it with `vite preview` on port 4173, so the app uses the `BACKEND_URL` from `public/config.js`. The tests need a running backend and its Postgres and OpenSearch:

- The tests talk to the backend at `BACKEND_URL` (default `http://localhost:3000`) and read Postgres directly (`POSTGRES_URL`, `POSTGRES_PORT`, `POSTGRES_USERNAME`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, default database `canknowpy_test`). Point both at the same backend `public/config.js` uses.
- Every test truncates every table except `migrations`, so never point them at a database you want to keep.
- A fake OpenAI-compatible server starts on port 8091 for the config tests, and the backend must be able to reach it on `localhost`.
- Tests run one at a time (`workers: 1`) because they share one database.

## Where Things Are

- `src/App.svelte` - Route table and the `authGuard` that redirects to `/login`
- `src/routes/` - One `.svelte` file per page
- `src/lib/components/ui/` - shadcn-svelte components
- `src/lib/components/` - Shared components (sidebar, integration form, tutorial)
- `src/lib/api.ts`, `src/lib/url.ts`, `src/lib/config.ts` - API wrapper, URL state helpers, runtime config

The other pages in this section cover [page structure](./page-structure.md), [components](./component-library.md), [event handling](./event-handling.md), [URL state](./url-state.md) and [API calls](./api-integration.md).
