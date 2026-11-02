# Reset Database

Resets Postgres, OpenSearch, and Redis to an empty, freshly-created
state, as if none of them had ever run Yew Search before.

**This is destructive and total.** Whatever each `*_URL` points at is
trusted completely - there is no name-based scoping to "Yew's own" data and
no confirmation prompt. Point `.env` at the environment you actually mean
to wipe before running it.

## What "freshly created" means per store

- **Postgres**: every table found in the `public` schema (via
  `pg_tables`, discovered dynamically rather than hardcoded) is
  `DROP TABLE ... CASCADE`'d, including the `migrations` table itself -
  TypeORM's migration ledger. There's no table this skips. Also drops
  every custom type (enum/composite/domain) in `public` - tables aren't
  the whole schema, and a custom type lives independently of any table,
  so `DROP TABLE` never touches it even with `CASCADE`. Found this the
  hard way: a leftover enum from a previous schema collided with a
  fresh migration's `CREATE TYPE`, exactly like a leftover table would
  have. Dropped
  sequentially, not in parallel: `CASCADE` on one table can also remove a
  dependent table still waiting in the list, so a later drop attempt on
  that already-gone table is expected and swallowed, not an error.
- **OpenSearch**: every index `cat.indices` returns is deleted outright
  (not just cleared) via `indices.delete`, including `es_migrations`.
  `cat.indices` with no pattern already excludes OpenSearch's own
  hidden/system indices (`.kibana`, `.security`, etc.) by default - those
  are cluster infrastructure, not application data, so there's nothing to
  filter by hand here. No other scoping - every real index found gets
  deleted.
- **Redis**: `FLUSHDB` on whatever DB index `REDIS_URL`'s path specifies -
  already equivalent to "freshly created" for Redis, no schema to drop.
  Still deliberately `FLUSHDB`, not `FLUSHALL` - dev and prod share one
  Redis container, split only by DB index, and `FLUSHALL` would take out
  both regardless of which one `REDIS_URL` names.

After this runs, the backend's next boot runs migrations automatically
(its Docker `CMD` runs `migration-pg:run:prod` and
`migration-opensearch:run:prod` before starting the server, skipped only
if `SKIP_MIGRATIONS=true` is set) and starts from a genuinely empty
database, so migration history and real schema state agree with each
other - nothing left over to collide with.

## Setup

1. Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

2. Point it at the environment you mean to wipe:

- `POSTGRES_URL`: full connection string, including the target database name.
- `OPENSEARCH_URL`: base URL of the OpenSearch instance.
- `REDIS_URL`: include the DB index in the path, e.g. `redis://host:6379/0`.

3. Install dependencies:

```bash
npm install
```

## Usage

```bash
npm run reset
```

Add `--debug` for a verbose rundown of exactly what's being touched before
it happens:

```bash
npm run reset -- --debug
```
