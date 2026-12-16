# Search Tuning

Eval harness for tuning OpenSearch hybrid (text + vector) search ranking
against `api.yewsearch.com`.

## Files

- `eval-queries.json` - fixed set of 53 queries: 17 against crawled
  docs.yewsearch.com pages and 36 against Wikipedia pages, each with a
  human-picked expected top result (`expectedSource`) and a one-line
  `rationale`.
- `current-config.json` - the embedding config under test: its id, the
  user-integration ids every query is scoped to, provider/model and
  chunking. Rewritten whenever a new embedding config is created (chunking
  or model change).
- `config-bge-m3.json`, `config-mxbai.json`, `config-qwen3-0.6b.json`,
  `config-qwen3-8b.json` - configs from the embedding-model comparison,
  run with `--config=<file>`.
- `run-eval.js` - runs every query, checks whether the expected source is
  hit@1 (top result) or hit@3, prints a per-query report, and appends a
  JSON record to `eval-history.jsonl` for before/after comparison across
  iterations.
- `eval-history.jsonl` - append-only log, one JSON object per eval run.

## Usage

`run-eval.js` uses the saved prod session from `lab/alan/client-cli`
(`../client-cli/session.json`), so log in there first.

```
node run-eval.js --mode=hybrid --label="baseline unweighted RRF"
node run-eval.js --mode=hybrid --config=config-bge-m3.json
```

Options: `--mode` (default `hybrid`), `--limit` (default 10), `--label`,
`--config` (default `current-config.json`).

Modes:

- `hybrid` - text + vector, merged via RRF, using the config's
  `embeddingConfigId`. The actual target of this loop.
- `elasticsearch` - text only. The name is kept because every
  `eval-history.jsonl` record uses it; it now runs the backend's normal
  text search, which fuses both OpenSearch text engines.

`postgres` and `vector` still parse but throw: the Postgres engine is gone,
and the backend no longer lets a search exclude the text engines.

## Scoring

Deliberately simple: two percentages, hit@1 and hit@3, against the fixed
query set. No composite/weighted score - each query's rationale in
`eval-queries.json` is the explanation for why a result should or
shouldn't rank where it does.

## Re-Indexing After a Chunking or Model Change

Chunk size/overlap or embedding model changes invalidate existing vectors,
so each change gets a new `embedding_config`. Attaching it to the
integration queues a backfill reindex on its own. To reindex an integration
again by hand, call:

```
POST /v1/user-integration-embedding-config/reindex/:userIntegrationId
```

Both are async: the reindex is queued and the request returns straight away
(the endpoint above returns `{ "queued": true }`). Check it has finished by
watching the doc count of the config's `embedding_chunks_{embeddingConfigId}`
OpenSearch index.
