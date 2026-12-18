# Testing

This page defines what kind of test to write for a given piece of backend
code. Getting this wrong is the fastest way to end up with either brittle
mock-heavy tests that don't catch real bugs, or missing coverage on code
that genuinely needs isolated unit tests.

## The Rule

| Code lives under... | Test type | Location |
|---|---|---|
| `backend/src/v1/**` (app modules: user, user-session, user-integration, user-integration-content, search, integration, and friends) | **E2E** for services/controllers; unit `.spec.ts` only for self-contained logic (see below) | `backend/test/v1/<module>/*.e2e-spec.ts` |
| `backend/src/integration/**` (integration plugins - crawler, ftp, gmail, hello-world - and the polling/task-execution engine) | **Unit tests** | Co-located: `backend/src/integration/<domain>/test/test.spec.ts`, or next to the file for polling (`polling.service.spec.ts`, `polling.processor.spec.ts`) |
| `backend/src/**/entities/*.entity.ts` | **Unit tests** (existing pattern, keep it) | Co-located: `*.entity.spec.ts` |

**Why the split:** the v1 app modules are thin CRUD/orchestration layers over
Postgres and each other - their real behavior only shows up when
exercised through the actual HTTP surface against a real database (auth
guards, DTO validation, TypeORM relations, session cookies all interacting
together). Mocking all of that to unit-test a service in isolation tests the
mocks, not the system. Integration plugins and the polling engine are the
opposite: self-contained logic (pagination, idempotency, task routing,
manifest parsing) that's slow and flaky to exercise through the full HTTP
stack and is much better tested in isolation with mocked network calls - see
`ai/skills/integrations/SKILL.md`'s Testing Structure section.

If you're adding coverage for a `v1` service or controller, write an `*.e2e-spec.ts` under `backend/test/v1/<module>/`, not a new `.spec.ts` next to the source file. The existing unit specs under `src/v1` cover self-contained logic that doesn't need the HTTP stack, such as search scoring and snippet helpers (`search/search.service.phrase.spec.ts`, `search/search.service.chunk-snippet.spec.ts`), and prompt building (`search/search-rag.prompt.spec.ts`).

## Running Tests

```bash
cd backend

# Lint (CI fails on lint errors)
pnpm run lint

# Unit tests (integration plugins, polling engine, entities)
pnpm run test          # once
pnpm run test:watch    # watch mode
pnpm run test:cov      # with coverage

# E2E tests (v1 app modules, full HTTP stack)
pnpm run test:e2e
```

E2E tests need Postgres and OpenSearch running, and both migration sets applied to the test database first. `App.init()` doesn't run migrations, so run them yourself, the same way CI does in `.github/workflows/push->*->api-lint-e2e.yaml`:

```bash
pnpm run migration-pg:run
pnpm run migration-opensearch:run
pnpm run test:e2e
```

E2E tests use `backend/test/util/app.module.ts`'s `App` helper, which boots the **real** `AppModule` (not a mock) with an in-memory session store and `supertest` driving real HTTP requests. It also calls `.overrideProvider(PollingModule)` with a stub, intended to keep the polling cron from running during tests. Each spec file's `beforeAll`/`afterEach` clears the database via `App.clearDatabase()` (`TRUNCATE ... RESTART IDENTITY CASCADE` on every table), so tests are not expected to coexist with data you care about.

### Test Database

`backend/test/setup.ts` loads `backend/.env.test` if present (falls back to CI-provided environment variables otherwise). **Point it at a dedicated test database, separate from local dev data.** Check `POSTGRES_DB`/`POSTGRES_URL` in `.env.test` before running `test:e2e` if you're unsure which database it targets. Running the e2e suite truncates every table in that database on every run; never point `.env.test` at a database with data you need.

### Parallel Workers

Unit and e2e tests run on two Jest workers, and each worker gets its own database so they can't wipe each other's data. Before the run, `backend/test/worker-databases.ts` creates `<POSTGRES_DB>_w1`, `<POSTGRES_DB>_w2` and so on, dropping any left from the last run:

- **Unit tests:** empty databases, because the entity specs build their own schema.
- **E2E tests:** copies of the migrated `POSTGRES_DB` (`CREATE DATABASE ... TEMPLATE`). Each worker also gets its own OpenSearch indexes under `<OPENSEARCH_INDEX>_w<n>`, migrated fresh. So `POSTGRES_DB` itself is only the template: migrate it as above, and nothing may be connected to it when the run starts.

As a guard, it refuses to run if `POSTGRES_DB` doesn't contain "test". Tests compile with ts-jest's `isolatedModules`, which keeps memory down but skips type-checking. Run `pnpm exec tsc --noEmit` for that, as CI does.

When you create `.env.test` from `backend/.env.test.example`, check the variable names against `backend/src/common/config/secrets.ts`: the backend reads `OPENSEARCH_HOST` / `OPENSEARCH_PORT`, while the example file uses `OPENSEARCH_CONNECTION_URL`.

### Frontend Tests

The frontend has Playwright tests, run with `pnpm run test` in `frontend/`. They are full-stack: they need a running backend with Postgres and OpenSearch, and they seed and clear data directly in Postgres. `.github/workflows/push->*->frontend-tests.yaml` shows the full setup CI uses.

## What This Looks Like in Practice

- Adding a field to `UserIntegration`? Add/extend an assertion in
  `backend/test/v1/user-integration/*.e2e-spec.ts` - don't add a
  `user-integration.service.spec.ts`.
- Building a new integration plugin? Follow
  `ai/skills/integrations/SKILL.md` - unit test it at
  `backend/src/integration/<domain>/test/test.spec.ts` with mocked network
  calls, per the existing `ftp` example.
- Changing `PollingScheduler`/`PollingProcessor` behavior? Extend
  `polling.service.spec.ts`/`polling.processor.spec.ts` - this is
  library-like execution-engine code, not a v1 CRUD module.
