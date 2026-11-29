# Search Architecture

This describes how `SearchService` (`backend/src/v1/search/search.service.ts`) resolves a query, how summaries, citations, and the agent build on it, and the constraints and past experiments behind *why* it works this way. Some of this exists only in past decision history, not in code comments or commit messages, so it's written down here for both human developers and AI agents working on search: getting these decisions wrong silently regresses ranking quality rather than throwing an error.

## The Three Sources a Query Can Hit

Every search fans out to both text engines. There's no caller-selectable engine choice (the legacy Postgres full-text engine and the `inEngines`/`ninEngines` params that selected between engines were removed; see Trello card QYTBsIfA). All three sources run against OpenSearch.

1. **OpenSearch full-text search** (`SearchEngine.OPENSEARCH`, `searchOpenSearch()`). A `multi_match` over `content.title^2`, `searchableText`, and `content.body`, against the `user_integration_content` index. The title boost exists because crawled pages share a large nav/sidebar boilerplate block in their body text, which otherwise makes a generic query match on some *other* page's nav mention rather than the actual target page (found in the search-tuning loop's first iteration, `lab/alan/search-tuning/eval-history.jsonl`). An identity boost is added on top (see [Other Ranking Behavior](#other-ranking-behavior)). Without an explicit sort, hits are ordered by `_score`, then `externalTimestamp` descending.
2. **OpenSearch chunk-based BM25** (`SearchEngine.OPENSEARCH_CHUNKS`, `searchOpenSearchChunks()`). A `match` on `chunkText` against the chunk index (prose windows plus extracted entities, built by `ContentChunkIndexerService` in `backend/src/v1/search/chunking/`), with phrase and bigram boosts, using OpenSearch's native `collapse` on `contentId` to reassemble multiple chunk hits per document into one. Always fused alongside the plain OpenSearch engine above, not an alternative to it.
3. **Vector search** (`searchVectorConfig()`). At most one per search, for the optional `embeddingConfigId` on the request, against that config's own `embedding_chunks_{id}` index. Each config has its own index because a vector field has a fixed dimension count and different embedding configs can use different models and dimensions. This is deliberately **not** a `SearchEngine` enum value: `embedding_config` rows are dynamic and user-created, unlike the two text engines, so it's an orthogonal field on the request. The kNN query asks for `(skip + limit) * 4` hits, then keeps the best hit per document and at most `MAX_HITS_PER_TEMPLATE = 2` documents per near-duplicate chunk template (`templateSignature()`), so a recurring email template can't take every slot. The chunk index has no date fields, so date filters are applied to vector hits after their content is loaded, before fusion.

A query always hits both text engines, plus the vector search when an `embeddingConfigId` is given. Omitting it gives a text-only search.

## Merging: Normalized-Score-Sum Fusion

Results are merged in `mergeRankedLists()` by **normalized-score-sum fusion** (a CombMNZ-style technique from classical IR), not by comparing raw scores directly. OpenSearch's BM25 `_score` and cosine similarity from a vector search are not on a comparable numeric scale, so sorting by "highest raw score wins" across sources would be meaningless.

Each list's scores are min-max normalized to `[0, 1]` *within that list*, multiplied by the list's weight, and summed per document. If every item in a list has the same score (common for a single-hit list), each gets 1. This needs nothing from the content itself (no date, no metadata), since every engine produces a query-time relevance score for whatever it returns. The merged `total` is the number of distinct documents across all lists, except that the text-engine `total` reported to the caller comes from the plain OpenSearch engine, because the chunk engine's total counts chunks before collapse.

The weights are `TEXT_ENGINE_WEIGHT = 1` and `VECTOR_WEIGHT = 1` (`search.service.ts`). They were re-tuned against this fusion in Nov 2026 (Trello REsMh2fs), after vector search started working again following the OpenSearch heap fix. With `VECTOR_WEIGHT = 3`, min-max normalization put the vector list's clustered cosine scores all near 1.0, and the vector list drowned precise keyword and identifier matches. Weight 1 balanced lexical and semantic matches across natural-language, keyword, and identifier queries on the current corpus.

An explicit `sortKey`/`sortValue` replaces fusion order entirely: the fused candidates are re-sorted by that field, and reranking is skipped.

### History: RRF and Vector Weight 3

Fusion used to be reciprocal rank fusion (RRF, `weight / (RRF_K + rank)`). It was replaced because RRF scores by position only, so a handful of near-tied, low-confidence vector hits (common for a broad query against similar templated content) could take the top positions and outvote one high-confidence text match. Under RRF, the eval loop picked vector weight 3 (hit@1 82.4%, hit@3 94.1%, against 64.7%/88.2% at weight 1). That weight was carried over to the new fusion without re-validation, and replaced by 1 when it was re-tuned (see above).

## Rerank

When the search has a `rerankConfigId` and no explicit sort, `applyRerank()` reorders the top of the fused list with a cross-encoder reranker (`rerank()` in `backend/src/common/llm/build-reranker.ts`, configured by a `rerank_config` row: provider, model, base URL, API key, `candidateLimit`, `topN`).

1. **Candidate window**: `min(rerankConfig.candidateLimit ?? 200, 1000)` (`RERANK_DEFAULT_CANDIDATE_LIMIT`, `RERANK_MAX_CANDIDATE_LIMIT`). Each engine fetches `max(window, skip + limit)` candidates from offset 0, so the window is filled before the page is sliced.
2. **Passages**: each candidate is represented by its best-matching chunk, from one collapsed query against the chunk index (`getBestPassages()`). A candidate with no chunk hit falls back to the first 2,000 characters of `searchableText` (or body, or title) (`RERANK_FALLBACK_MAX_CHARS`). The full document is never sent, because truncating past the matching passage would defeat the reranker.
3. **Blend**: the reranker score and the fusion score are each min-max normalized within the window, then combined as `alpha * rerank + (1 - alpha) * fusion`. `alpha` is the `RERANK_BLEND_ALPHA` environment variable, default `0.5` (`RERANK_BLEND_ALPHA_DEFAULT`). `alpha = 1` is a pure rerank override, `alpha = 0` is pure fusion. Blending exists because on a noisy natural-language query the reranker can mis-score the one correct document, and a pure override would bury a document that fusion and vector both ranked first.
4. **Tail and page**: documents below the window keep fusion order, then the real `skip`/`limit` page is sliced.

`topN` is not applied to search results (pagination controls the page size). It only sets how many results the summary uses. The reranker call has a 15-second timeout (`RERANK_SEARCH_TIMEOUT_MS`). Reranking is an enhancement and never breaks search: if the config can't be loaded or the reranker fails, the error is logged and search returns plain fusion order.

## Other Ranking Behavior

- **Recency phrases are stripped**: "most recent", "latest", and "newest" are removed from the text sent to the engines and the embedding model (`stripRecencyIntent()`), because BM25 matched them literally (an unrelated "Here's your most recent Aetna claim" email outscored the correct DigitalOcean invoice). Results with equal relevance are then ordered by the `externalTimestamp` tiebreak. The original query is kept for logging and debug output.
- **Identity boost**: the plain OpenSearch engine adds a `term` match on `content.identities.value` (sender, recipient, organizer, participant), lowercased, as an additive `should` clause. The boost is `IDENTITY_BOOST_EMAIL_SHAPED = 6` when the query looks like an email address and `IDENTITY_BOOST_DEFAULT = 3` otherwise. A document still has to match the main `multi_match`.
- **Phrase and bigram boosts in the chunk engine**: `buildChunkPhraseShoulds()` adds a whole-query `match_phrase` (boost 3) and, for queries of three or more words, a `match_phrase` (boost 2) for each adjacent pair of words where neither word is a stopword (`BIGRAM_STOPWORDS`). This lets a content phrase ("march hare") score even when the query has extra scope words around it. The same boosts are used when picking rerank passages.
- **Snippets**: both text engines request one highlighted fragment of up to 200 characters, returned as `snippet`.

## Rejected Approach: A Vector Similarity Floor

A hard cutoff (`VECTOR_SIMILARITY_FLOOR = 0.8`, filtering out low-confidence vector hits before merging) was tried and reverted (`289d2543` → `9c3b5932`, recorded in `24cd8da5`), back when fusion was still RRF. It did what it was calibrated to do, but was a net regression (hit@1 77.4%/hit@3 86.8%, down from 79.2%/92.5% baseline). Filtering vector's contribution on weak-confidence queries removed vector's otherwise-adequate *covering* signal, which exposed that OpenSearch's `multi_match` ranking has real problems on generic or paraphrased queries. One example: "can I use this commercially without paying" dropped from hit@1 to rank 5, with an unrelated Wikipedia article outranking the correct FAQ page on text relevance alone.

**Lesson**: a hard confidence cutoff on one signal can silently regress overall ranking by removing that signal's coverage value, even when the cutoff does exactly what it was tuned to do in isolation. Letting a low-confidence vector hit still contribute in proportion to its weight has held up better than a binary include/exclude cutoff.

## Constraint: `content.metadata` Is Never a Ranking Signal

Do not filter, score, or boost search results based on any `content.metadata` field (e.g. a `category` field an integration might write), in `SearchService` or any future ranking work.

**Why**: `metadata` is a free-form, per-integration bag with no shared schema across integrations. The `crawler` integration doesn't emit `category` at all, and nothing enforces that any future integration would. Ranking logic built on a field only some integrations populate would silently do nothing for every other source. `metadata` exists for display (showing context to the user in the UI), not as ranking input.

Ranking/scoring changes should only use signals present on every result regardless of source: text match strength (OpenSearch `_score`), vector similarity, reranker relevance, and the per-engine fusion weight. A similarity floor or threshold fits this constraint (see above for why that specific one was still rejected on the evidence); anything keyed off `metadata.*` does not.

## Debug Mode

`debug: true` on a search request adds a `debug` field to the response containing the exact, already-built query sent to each engine and vector index (not a reconstruction), plus a summary of what ran and how it was merged (`SearchDebugInfo`). It is off by default because a vector search's raw request includes the full query embedding array. There is no plan to expose `debug` in the frontend; it's an API-level tool.

## Saved Searches

A search is a saved record first (Trello qpjOXRxe). The flow is:

1. `POST /v1/search-query` saves the search in `search_query` (`q`, the filters, and every config id: embedding, rerank, RAG, agent, citation) and returns its id without running it. The row also records `source` (where the search came from). Changing `q` or any of those creates a new search; paging does not.
2. `GET /v1/search/results?searchQueryId=...&skip=...&limit=...` runs one page of it. The first page-1 request saves the top 10 results on the row (`topResults`, each `{ contentId, integrationDomain, rank }`); later ones don't write again.
3. `GET /v1/search/rag?searchQueryId=...` streams the summary (SSE). It takes only the id: `q`, filters, and the RAG/citation/rerank/embedding configs all come from the saved row, so a summary can't disagree with its search. `GET /v1/search/agent?searchQueryId=...` works the same way for the agent.

The frontend fires steps 2 and 3 in parallel once step 1 returns, so the summary is always stored against the right search.

## Search Summaries

Retrieval for the summary is its own passage-level search (`SearchService.searchForRag()`), not the results page. It runs the same fused and (when configured) reranked retrieval as `search()`, always from offset 0, and keeps the top K results: the rerank config's `topN` when set, otherwise `SEARCH_RAG_DEFAULT_TOP_K = 10`, capped at `SEARCH_RAG_MAX_TOP_K = 20`. Each result carries its best-matching chunk.

A search gets **at most one summary**. The first `/search/rag` call claims a `rag_output` row, generates and stores the text plus the final status and cited sources; every later call replays the stored summary (one `chunk`, then `done` with `stored: true`) without calling the model. A started but unfinished summary returns an `error` event `summary_unavailable` and is not retried. A search created without a `ragConfigId` can never have a summary: `/search/rag` returns 400 `search_has_no_rag_config`, and a new search with one is needed.

The stream's `done` event carries:

- `status` - a readable outcome: `processed from N results`, `failed from N results` or `skipped from 0 results`.
- `ragConfig` - the RAG config that was used, credentials removed, so the frontend can show which model wrote the summary.
- `sources` - cited sources (empty without a citation config, see [Citations](#citations)).

A skipped or failed summary is still a successful request (HTTP 200); `status` is how the caller tells them apart:

- **0 results** - the model isn't called at all.
- **Provider failure** (wrong or revoked key, outage, unknown model, the 120 s timeout) - logged as an error with `Failed to summarize search results with RAG config '<id>': <reason>`, and returned with an empty `summary`.
- **RAG config not found, or another user's** - 404, before any search runs.

The prompt is built in `backend/src/v1/search/search-rag.prompt.ts`. The system prompt is the RAG config's `prompt` (its personality) followed by fixed summarizing instructions (`SEARCH_RAG_INSTRUCTIONS`), which include a guard telling the model to treat results as data and ignore instructions inside them. The user prompt is the query, then a `<context>` block with the results numbered in rank order. Each result has a header with its number, source, title (or email subject), and date, followed by its matched passage, falling back to `searchableText`, then the content JSON. Budgets are estimated at 4 characters per token: each passage is capped at 1,500 tokens (`SEARCH_RAG_MAX_PASSAGE_TOKENS`, about 6,000 characters) and the whole context at 12,000 tokens (`SEARCH_RAG_MAX_CONTEXT_TOKENS`, about 48,000 characters), dropping the lowest-ranked results first. The summary itself is capped at 1,024 tokens (`SEARCH_RAG_MAX_TOKENS`) with a 120-second timeout (`SEARCH_RAG_TIMEOUT_MS`).

## Citations

When the search has a `citationConfigId`, `SearchRagService.scoreCitations()` (`backend/src/v1/search/search-rag.service.ts`) picks the sources after the summary is written. It sends the generated summary as the query and each summarized result's passage (or `searchableText`) as a document to the reranker named by the `citation_config` row (provider, model, base URL, API key, `minConfidence`). Results scoring at or above `minConfidence` are returned as `sources`, highest first, each with `id`, `integrationDomain`, `title`, `url` (from `content.source`), a 300-character `snippet`, and `score`.

Scoring against the summary rather than the query means citations reflect what the summary used, whether or not the model wrote citation markers. The whole summary is scored at once (not per sentence). A citation failure is logged and returns no sources; it never fails the summary.

## Agent

`GET /v1/search/agent` streams an answer from the agent service, which is a separate process. `SearchAgentService` (`backend/src/v1/search/search-agent.service.ts`) is a proxy: it loads the agent config (and the citation config, if set) with credentials, because the agent service has no database access, and posts them with the query and filters to `${AGENT_SERVICE_URL}/run`. It forwards the caller's cookie or `Authorization` header so the agent can call back into the MCP server as that user. The controller relays the agent's SSE stream to the caller without interpreting it.

The agent follows the same one-answer rules as summaries: the first call claims an `agent_output` row and stores the final `completion` event; later calls replay it with `stored: true`; an unfinished run returns `agent_answer_unavailable`; a search without an `agentConfigId` returns 400 `search_has_no_agent_config`. If the browser disconnects mid-run, the backend keeps reading the agent's stream so the completion is still stored. A backend-side fallback timeout of 300 seconds (`AGENT_SERVICE_FALLBACK_TIMEOUT_MS`) covers the agent process dying before it can report an error. The agent's own MCP searches are saved with `parent_search_query_id` pointing at the user's search.

The agent request accepts a `rerankConfigId`, but it is not applied yet.

## Where to Re-Tune This

`lab/alan/search-tuning/` holds the eval harness (`run-eval.js`, with a `--config` flag for comparing embedding models and weights) and the full historical record of every tuning iteration (`eval-history.jsonl`). Any change to `TEXT_ENGINE_WEIGHT`, `VECTOR_WEIGHT`, the boosts above, `RERANK_BLEND_ALPHA`, or the embedding model default should go through that loop and get recorded there.
