# Search

This module runs searches over synced integration content and keeps a record of every search. It also streams the two things built on top of a search: the summary (RAG) and the agent answer.

Search runs entirely on OpenSearch. There's no Postgres full-text search here; Postgres only holds the `search_query` records and the content rows that results are hydrated from.

## How a Search Flows

A search is a saved record first, then everything runs against its id.

1. `POST /v1/search-query` saves the search (the query text, filters and chosen configs) and returns its id straight away. Nothing has run yet.
2. The client then calls, in parallel if it likes:
   - `GET /v1/search/results?searchQueryId=…` for the ranked results
   - `GET /v1/search/rag?searchQueryId=…` for the summary, streamed as SSE
   - `GET /v1/search/agent?searchQueryId=…` for the agent answer, streamed as SSE
3. Each of those reads the `search_query` row and rebuilds the pipeline input from its `query` jsonb (`searchInputFromQuery()` in `search-query.service.ts`), so paging, the summary and the agent can never disagree with the search they belong to.

## Data Model

### `search_query`

Defined in `entities/search-query.entity.ts`.

| Column                   | Type          | Notes                                                                                                 |
| ------------------------ | ------------- | ----------------------------------------------------------------------------------------------------- |
| `id`                     | uuid          | Primary key                                                                                           |
| `user_id`                | uuid          | Who searched. Always the caller; it's never taken from the request body                               |
| `query`                  | jsonb         | `q`, filters and config ids (`embeddingConfigId`, `rerankConfigId`, `ragConfigId`, `agentConfigId`, `citationConfigId`) |
| `source`                 | varchar(20)   | `api` (REST) or `mcp` (the MCP search tool). See `SEARCH_QUERY_SOURCES`                               |
| `top_results`            | jsonb, null   | First (up to) 10 results as `{ contentId, integrationDomain, rank }`, written once on the first page-1 request |
| `parent_search_query_id` | uuid, null    | The search that caused this one, e.g. the user search an agent's MCP searches were made for. `SET NULL` on delete |
| `ip_address`             | varchar, null | `req.ip` of the request                                                                               |
| `created_at`             | timestamptz   |                                                                                                       |

When a search is saved, `SearchQueryService.createOne` fills in config ids from the caller's user settings for any config kind the caller can't list (and so couldn't have picked). Someone who can list a kind picked deliberately, "none" included, so their choice stands.

Summaries and agent answers live in their own tables, `rag_output` and `agent_output` (see `../rag-output/` and `../agent-output/`), one per search.

## Endpoints

### Search Query (`search-query.controller.ts`)

| Method | Path                     | Grant                 | What it does                                                                 |
| ------ | ------------------------ | --------------------- | ---------------------------------------------------------------------------- |
| POST   | `/v1/search-query`       | none (own row only)   | Saves a search and returns it with its id                                    |
| GET    | `/v1/search-query`       | `searchQuery.readMany` | Search history, newest first. Supports `skip`, `limit`, `userId`, `inSources`, `ninSources` |
| GET    | `/v1/search-query/:id`   | `searchQuery.readOne` | One search, used to restore an open history item on refresh                  |

### Search (`search.controller.ts`)

All three take a `searchQueryId` and 404 if the caller can't read that search.

| Method | Path                  | Grant            | What it does                                                                                          |
| ------ | --------------------- | ---------------- | ----------------------------------------------------------------------------------------------------- |
| GET    | `/v1/search/results`  | `search.results` | Runs the saved search. Takes `skip`, `limit` and `debug`. The first page-1 call snapshots `top_results` |
| GET    | `/v1/search/rag`      | `search.rag`     | Summary as SSE (`chunk`, then `done` or `error`). 400 if the search has no `ragConfigId`               |
| GET    | `/v1/search/agent`    | `search.agent`   | Relays the agent service's SSE stream unchanged. 400 if the search has no `agentConfigId`             |

A search gets at most one summary and one agent answer. The controller claims a `rag_output` or `agent_output` row before generating, so a concurrent call loses the unique-index race instead of generating a second one. Later calls replay the stored output with `stored: true`. A claim row with no output (still running, or it died) comes back as an `error` event (`summary_unavailable` / `agent_answer_unavailable`) and isn't retried; a new search is needed.

Once an SSE stream has started the status is locked at 200, so errors after that point arrive as a typed `error` event rather than an HTTP code.

## Retrieval Pipeline (`SearchService.search`)

1. **Scope.** `readOrganizationScope()` turns the `search` recipe into a list of reachable user integration ids (your own, plus integrations shared with a team you're on), because OpenSearch can't run `secure()`'s SQL. Every engine filters by that list.
2. **Text engines.** Both always run (`DEFAULT_SEARCH_ENGINES`):
   - `opensearch`: BM25 `multi_match` over the per-document content index (`USER_INTEGRATION_CONTENT_INDEX`, written by `../user-integration-content/opensearch-content.service.ts`), with identity-field boosts for exact matches.
   - `opensearch_chunks`: BM25 over the chunk index (`CONTENT_CHUNKS_INDEX`, prose windows plus extracted entities, built by `chunking/content-chunk-indexer.service.ts`), collapsed back to one hit per document. Adjacent content-word bigrams get a phrase boost.
3. **Vector.** When the search has an `embeddingConfigId`, `searchVectorConfig()` runs a kNN query against that config's own OpenSearch index (see `../embedding-config/embedding-opensearch.service.ts`), deduped by content id and capped per recurring template.
4. **Fusion.** `mergeRankedLists()` min-max normalizes each list's scores to [0, 1] and sums them by weight (`TEXT_ENGINE_WEIGHT`, `VECTOR_WEIGHT`). This replaced RRF, which looked only at rank position and let low-confidence vector hits outvote a strong text match. Vector hits are hydrated from Postgres and date-filtered before fusion.
5. **Rerank (optional).** With a `rerankConfigId` and no explicit sort, `applyRerank()` reorders the top `candidateLimit` window using each candidate's best-matching chunk as the passage. The rerank score is blended with the fusion score (`RERANK_BLEND_ALPHA` env var, default 0.5). A missing config or failed rerank call is logged and search falls back to fusion order.
6. **Page.** `skip`/`limit` are applied last. With `debug=true` the response includes the raw OpenSearch queries.

`searchForRag()` runs the same fused and reranked retrieval for summaries, but always from offset 0, capped at the rerank config's `topN` (or a default), and returns each result with its best passage from the chunk index (`getBestPassages()`).

## Services

| Service              | Method                              | Caller model                                                                                         |
| -------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `SearchService`      | `search(caller, values)`            | `search.results`; your own content plus integrations shared with your teams                          |
| `SearchService`      | `searchForRag(caller, values)`      | `search.rag`; same row scope                                                                         |
| `SearchQueryService` | `createOne({ caller, query, source, … })` | No grant; the row's `userId` is always the caller                                              |
| `SearchQueryService` | `setTopResultsIfEmpty(caller, id, topResults)` | Own rows only; writes only while `top_results` is null                                    |
| `SearchQueryService` | `readOne({ caller, id })`           | `searchQuery.readOne`; own rows, or any org member's with `.others`. Returns null when not reachable |
| `SearchQueryService` | `readMany({ caller, … })`           | `searchQuery.readMany`; same row scope                                                               |
| `SearchRagService`   | `summarize(caller, input, onChunk)` | Internal: only the controller calls it, after `search.rag` is checked                                |
| `SearchAgentService` | `run(input)`                        | Internal: only the controller calls it, after `search.agent` is checked                              |

`SearchAgentService.run` resolves the agent and citation configs with credentials (the agent service has no database), POSTs to `${AGENT_SERVICE_URL}/run` with the caller's cookie or `Authorization` header, and returns the raw response for the controller to pipe through.

The recipes are in `search.permission.ts`, `search-query.permission.ts`, `search-rag.permission.ts` and `search-agent.permission.ts`. See `docs/developer-docs/backend/permission-recipes.md` for how recipes work.

## Related Files

- `search.service.ts`, `search-query.service.ts`, `search-rag.service.ts` (plus `search-rag.prompt.ts`), `search-agent.service.ts`
- `chunking/` for the chunk index: `content-chunk-indexer.service.ts`, `content-chunk-opensearch.service.ts`, `entity-extraction.ts`
- `dto/request.dto.ts`, `dto/response.dto.ts`, `dto/search-query.dto.ts`
- `backend/src/mcp/tools/search.tool.ts` records `mcp` searches
- `docs/developer-docs/backend/search-architecture.md`
