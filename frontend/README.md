# Frontend

The Canknowpy web app: search, summaries, the agent, and the pages for
connecting sources and managing configs. It's a static single-page app built
with Svelte 5, Vite and Tailwind 4, using shadcn-svelte components. It talks
to the backend's HTTP API from the browser and has no server of its own.

## Layout

| Path                              | What it is                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| `src/App.svelte`                  | The route table, the auth guard and the page shell                                      |
| `src/routes/`                     | One component per page                                                                  |
| `src/lib/components/ui/`          | shadcn-svelte components                                                                |
| `src/lib/components/integration/` | The integration setup form, built from each integration's `controlFlow` in its manifest |
| `src/lib/stores/`                 | Stores for auth, permissions, theme and the sidebar                                     |
| `src/lib/tutorial/`               | The first-time setup tutorial                                                           |
| `src/lib/api.ts`                  | `authenticatedFetch`, which pages use to call the backend                               |
| `test/`                           | Playwright tests                                                                        |

Routing is hash-based (`svelte-spa-router`), so every page lives under `/#/`.

## Run It

```bash
pnpm install
cp public/config.example.js public/config.js
pnpm run dev
```

The app runs on http://localhost:5173 and needs a running backend.

## Configuration

`BACKEND_URL` is the only setting the app reads. It's loaded at runtime, not
built in:

- **Locally** it comes from `public/config.js` (gitignored). Without that file
  the app uses `http://localhost:3000`.
- **In Docker** `entrypoint.sh` writes `dist/config.js` from the `BACKEND_URL`
  environment variable when the container starts.

The browser makes the requests, so `BACKEND_URL` has to be reachable from the
browser, and the backend's `CORS_ORIGINS` has to allow the app's origin.

The container also reads `VERSION` (served at `/version.json`) and `LOKI_URL`
(if set, it logs its version to Loki on startup).

## Checks

| Command            | What it does                                       |
| ------------------ | -------------------------------------------------- |
| `pnpm run check`   | Type checks with `svelte-check`                    |
| `pnpm run format`  | Formats with Prettier (`format:check` only checks) |
| `pnpm run build`   | Builds to `dist/`                                  |
| `pnpm run preview` | Serves the build                                   |
| `pnpm run test`    | Runs the Playwright tests against the build        |

The tests are full-stack. They need a running backend, and they **truncate
every table** in the Postgres database they're pointed at (the `POSTGRES_*`
variables, default `canknowpy_test` on `localhost:5432`), so never point them at a
database you want to keep. They also clear and write OpenSearch.
`.github/workflows/push->*->frontend-tests.yaml` shows the whole setup.

## Docker

The image builds from the repo root, because it needs `tsconfig.base.json`:

```bash
docker build -f frontend/Dockerfile -t canknowpy-frontend .
```

It serves the built files on port 3000.
