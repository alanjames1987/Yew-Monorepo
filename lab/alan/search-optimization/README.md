# search-optimization

Autonomous search-quality optimization loop for Yew Search. Full spec: Trello epic https://trello.com/c/REsMh2fs - read that first, this README is just how to run what it describes.

Replaces the retired `lab/alan/search-tuning/` (crawler-only, no longer maintained).

## Setup

```bash
cp .env.example .env   # fill in real prod creds - see comments in the file
pnpm install
```

## Phases, in order

1. **Provision data** (`01-provision-data/`)
   ```bash
   pnpm run provision-test-user -- <password>   # prints TEST_USER_ID / TEST_USER_SESSION_COOKIE - add to .env
   pnpm run copy-from-alan                        # TODO: not yet implemented
   pnpm run generate-synthetic-content             # TODO: content generation works, real ingestion wiring doesn't yet
   pnpm run backup-test-user
   ```
2. **Golden set** (`02-golden-set/`)
   ```bash
   pnpm run generate-golden-queries
   pnpm run verify-golden-queries   # writes golden-set.jsonl + held-out-set.jsonl (gitignored, NOT committed - see below)
   pnpm run spot-check              # human eyeball of a random sample before trusting the pipeline at scale
   ```
3. **Judge calibration** (`03-judge-calibration/`)
   ```bash
   pnpm run measure-judge-noise   # update loop.ts's MIN_IMPROVEMENT_MARGIN with the suggested value
   ```
4. **Backend environment** - handled by `lib/backend-process.ts`, used by every later step. Requires the backend's own `pnpm install` to already be done in `../../../../backend`.
5. **Knobs** (`04-knobs/`) - scoring knobs (`title-boost.ts`, `multi-match-type.ts`, `identity-boost.ts`) are fully implemented. Indexing knobs (`bm25-length-norm.ts`, `passage-chunking.ts`) are blocked on the backend reindex API described in `05-reindex/reindex-from-postgres.ts`'s TODO - build that first.
6. **The loop** (`06-loop/`)
   ```bash
   pnpm run eval   # one-shot score against the current code, no changes made
   pnpm run loop   # the long-running optimizer - hours to a day+, see Trello epic step 6
   ```
7. **Human review** - not yet scripted. At the end of a `loop` run, review the commits it made (one per kept improvement) and open a PR manually.

## What's real vs. stubbed right now

Real/working: `lib/` (env, backend-client, backend-process, langchain-client, judge, postgres-client, opensearch-client, source-patch), `provision-test-user.ts`, `backup/restore-test-user-data.ts`, `generate/verify-golden-queries.ts`, `spot-check-sample.ts`, `measure-judge-noise.ts`, the three scoring knobs, and the loop orchestrator itself (`loop.ts`/`run-eval.ts`).

Explicitly stubbed with a TODO, blocked on a decision or another prerequisite: `copy-from-alan.ts` (needs a sampling decision), `generate-synthetic-content.ts` (generation works, real-ingestion wiring doesn't), `reindex-from-postgres.ts` and the two indexing knobs (blocked on a new backend API endpoint that doesn't exist yet - see Trello epic step 3).

## Logs and data

`logs/`, `data/`, and `02-golden-set/*.jsonl` are all gitignored - none of this is committed. The golden/held-out sets contain real content copied from Alan's account (`copy-from-alan.ts` pulls from all domains, including gmail) - redaction/anonymization is an open question, deferred until a real storage destination (a future private repo, or S3/Minio) is chosen. In the meantime these files only exist locally - back them up (`backup-test-user-data.ts` should cover them, not just Postgres/OpenSearch content) or a lost disk means redoing real LLM generation+verification spend.
