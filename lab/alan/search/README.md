# search

Standalone, auth-free copies of the real search backend's query logic -
one script per engine, each talking directly to the live
Postgres/Elasticsearch cluster (same one the backend uses) instead of
going through the HTTP API, session auth, or NestJS at all. Built for fast
local iteration while diagnosing/tuning search relevance - edit the query
body in the script, run it, see real results immediately.

Each script is a deliberate copy of the matching method in
`backend/src/v1/search/search.service.ts`, not an import of it - they're
meant to be hacked on freely without touching real backend code.

## Files

- `search-bm25.ts` - copy of `searchElasticsearch`'s `multi_match` query
  (text-only, no vector, no RRF).
- `search-vector.ts` - not yet written (vector/kNN-only, mirroring
  `searchVectorConfig`).
- `search-rrf.ts` - not yet written (full hybrid merge, mirroring
  `search()`'s reciprocal-rank-fusion path).

## Setup

```
cp .env.example .env
# fill in ELASTICSEARCH_HOST/PORT/USERNAME/PASSWORD/INDEX and a real
# TEST_USER_ID
```

`.env` is gitignored - never commit real credentials into it.

## Setup (continued)

```
npm install
```

## Usage

```
node --experimental-strip-types --env-file=.env search-bm25.ts "some query" [limit]
```

or, via the package.json script:

```
npm run bm25 -- "some query" [limit]
```

`--experimental-strip-types` is required because these are plain `.ts`
files run directly by Node (v22.6+), not pre-compiled or run through
ts-node - Node 23.1 still needs the flag explicitly. `limit` defaults to
10.

## Why the real @elastic/elasticsearch client

Uses the actual `@elastic/elasticsearch` package (same version the
backend depends on), with the `Client` constructed the same way
`elasticsearch.module.ts` does - deliberately not a raw HTTP call, so
this is as close to a one-to-one reproduction of what the backend sends
as possible rather than just an approximation of it. One departure from
`lab/alan/search-tuning/run-eval.js`'s zero-dependency convention, worth
it here for that fidelity.
