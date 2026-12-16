# Search

Standalone, auth-free copies of the real search backend's query logic -
one script per engine, each talking directly to the live OpenSearch
cluster (the same one the backend uses) instead of
going through the HTTP API, session auth, or NestJS at all. Built for fast
local iteration while diagnosing/tuning search relevance - edit the query
body in the script, run it, see real results immediately.

Each script is a deliberate copy of the matching method in
`backend/src/v1/search/search.service.ts`, not an import of it - they're
meant to be hacked on freely without touching real backend code.

## Files

- `search-bm25.ts` - copy of `searchOpenSearch`'s `multi_match` query plus
  the `content.identities` exact-match `should` clause (text-only, no
  vector, no RRF).
- `search-vector.ts` - copy of `searchVectorConfig` +
  `EmbeddingOpenSearchService.searchVector` (embeds the query with the
  real `OllamaEmbeddings` class, only the `ollama` provider branch
  implemented so far).
- `search-rrf.ts` - not yet written (planned: full hybrid merge).

## Setup

```
npm install
cp .env.example .env
# fill in OPENSEARCH_HOST/PORT/USERNAME/PASSWORD/INDEX and a real
# TEST_USER_ID; search-vector.ts also needs EMBEDDING_CONFIG_ID,
# EMBEDDING_PROVIDER, EMBEDDING_MODEL and EMBEDDING_BASE_URL
```

`.env` is gitignored - never commit real credentials into it.

## Usage

```
node --experimental-strip-types --env-file=.env search-bm25.ts "some query" [limit]
```

or, via the package.json scripts:

```
npm run bm25 -- "some query" [limit]
npm run vector -- "some query" [limit]
```

`--experimental-strip-types` is required because these are plain `.ts`
files run directly by Node (v22.6+), not pre-compiled or run through
ts-node - Node 23.1 still needs the flag explicitly. `limit` defaults to
10.

## Why the Real @opensearch-project/opensearch Client

Uses the actual `@opensearch-project/opensearch` package, with the
`Client` constructed the same way
`opensearch.module.ts` does - deliberately not a raw HTTP call, so this
is as close to a one-to-one reproduction of what the backend sends as
possible rather than just an approximation of it. One departure from
`lab/alan/search-tuning/run-eval.js`'s zero-dependency convention, worth
it here for that fidelity. Note this client wraps every response in
`{body, statusCode, headers}` - unlike the Elasticsearch 8.x client this
replaced, which returned the body directly - so every response read in
these scripts destructures `.body` first.

The lab pins `^2.13.0` while the backend is on `^3.10.0`, so the client
versions differ; bump the lab's dependency if a difference between them
matters to what you're testing.
