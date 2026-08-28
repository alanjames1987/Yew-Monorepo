# search-tuning

Eval harness for the Elasticsearch hybrid/vector search-ranking loop
against `api.yewsearch.com`. Not Postgres - that engine is out of scope,
kept only as an occasional sanity baseline.

## Files

- `eval-queries.json` - fixed set of 17 queries against the 17 usable
  crawled docs pages (the 18th, `installation`, 404s and is excluded), each
  with a human-picked expected top result and a one-line rationale.
- `current-config.json` - the embedding config currently attached to the
  test crawler integration (id, provider/model, chunking). Rewritten
  whenever a new embedding config is created (chunking or model change).
- `run-eval.js` - runs every query, checks whether the expected doc is
  hit@1 (top result) or hit@3, prints a per-query report, and appends a
  JSON record to `eval-history.jsonl` for before/after comparison across
  iterations.
- `eval-history.jsonl` - append-only log, one JSON object per eval run.

## Usage

```
node run-eval.js --mode=hybrid --label="baseline unweighted RRF"
```

Modes: `postgres` (baseline reference only), `elasticsearch` (text only),
`vector` (embedding only), `hybrid` (text + vector, merged via RRF - the
actual target of this loop).

## Scoring

Deliberately simple: two percentages, hit@1 and hit@3, against the fixed
query set. No composite/weighted score - each query's rationale in
`eval-queries.json` is the explanation for why a result should or
shouldn't rank where it does.

## Re-indexing after a chunking/model change

Chunk size/overlap or embedding model changes invalidate existing vectors.
After creating a new `embedding_config` and attaching it to the
integration, call:

```
POST /v1/user-integration-embedding-config/reindex/:userIntegrationId
```

This can take longer than the ALB's timeout for larger content sets (seen
as a 504 client-side even though the reindex completes server-side) -
verify completion by checking the `embedding_chunks_{id}` Elasticsearch
index doc count rather than trusting the HTTP response.
