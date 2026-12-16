import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { API, Client, Types } from '@opensearch-project/opensearch';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import { UserIntegrationContent } from '../user-integration-content/user-integration-content.service';
import {
  ContentDocument,
  USER_INTEGRATION_CONTENT_INDEX,
} from '../user-integration-content/opensearch-content.service';
import {
  CONTENT_CHUNKS_INDEX,
  ContentChunkDocument,
} from './chunking/content-chunk-opensearch.service';

import { EmbeddingConfigService } from '../embedding-config/embedding-config.service';
import { EmbeddingOpenSearchService } from '../embedding-config/embedding-opensearch.service';
import { buildEmbeddings } from '../embedding-config/providers/build-embeddings';

import {
  RerankConfigService,
  RerankConfig,
} from '../rerank-config/rerank-config.service';
import {
  rerank,
  RERANK_DEFAULT_CANDIDATE_LIMIT,
  RERANK_MAX_CANDIDATE_LIMIT,
  RERANK_SEARCH_TIMEOUT_MS,
} from '../../common/llm/build-reranker';

import { searchLogs } from './search.log';
import {
  SEARCH_RAG_DEFAULT_TOP_K,
  SEARCH_RAG_MAX_TOP_K,
} from './search-rag.prompt';
import { OrganizationUserService } from '../organization-user/organization-user.service';
import { UserIntegrationService } from '../user-integration/user-integration.service';
import { Caller, callerLabel } from '../../common/permission/caller';
import { reachableUserIntegrationIds } from '../../common/permission/secure';
import { searchRecipe } from './search.permission';

// Fallback passage length (chars) when a candidate has no matching chunk in
// the chunk index - the reranker gets a truncated slice of searchableText
// rather than nothing. Passage-level reranking (a real chunk) is always
// preferred; this is only the no-chunk edge.
const RERANK_FALLBACK_MAX_CHARS = 2_000;

// How much the cross-encoder reranker's score counts vs the fusion (BM25 +
// vector) score when ordering the candidate window. The reranker is precise
// but a black box - on a noisy NL query it can mis-score the one correct doc,
// and under a pure override (alpha=1) that buries a doc fusion+vector strongly
// agreed was #1. Blending treats rerank as one more weighted signal (both
// min-max normalized within the window) so strong fusion hits stay near the
// top while the reranker still refines. alpha=1 is pure rerank (the old
// override), alpha=0 is pure fusion. Tuned via the reranker eval loop.
const RERANK_BLEND_ALPHA_DEFAULT = 0.5;

// Engines

export enum SearchEngine {
  OPENSEARCH = 'opensearch',
  // Chunk-based BM25 rearchitecture (see the Trello epic: chunk-based
  // BM25 + OpenSearch collapse + RRF fusion). Queries the chunk index
  // (prose windows + extracted entities) built by
  // ContentChunkIndexerService instead of the single-document content
  // index, using OpenSearch's native `collapse` for chunk-to-document
  // reassembly. Always run fused alongside OPENSEARCH - see
  // DEFAULT_SEARCH_ENGINES below.
  OPENSEARCH_CHUNKS = 'opensearch_chunks',
  // No VECTOR value here, deliberately - embedding_config rows are
  // dynamic, user-created, with no fixed enumeration, so vector search
  // doesn't fit as a SearchEngine value the way the text engines do (a
  // small, fixed, code-defined set). It's a separate, orthogonal
  // `embeddingConfigId` field on the request instead - see
  // plans/advanced-search-vector-embeddings.md "Search flow".
}

// Every search fans out to both text engines, fused together.
const DEFAULT_SEARCH_ENGINES: SearchEngine[] = [
  SearchEngine.OPENSEARCH,
  SearchEngine.OPENSEARCH_CHUNKS,
];

// Sort keys are mapped per-engine rather than interpolated into a query.
// Keep this to fields that exist in both representations.
const SEARCH_SORT_FIELDS = {
  userIntegrationId: {
    openSearch: 'userIntegrationId',
    content: 'userIntegrationId',
  },
  integrationDomain: {
    openSearch: 'integrationDomain',
    content: 'integrationDomain',
  },
  integrationVersion: {
    openSearch: 'integrationVersion',
    content: 'integrationVersion',
  },
  contentSize: {
    openSearch: 'contentSize',
    content: 'contentSize',
  },
  externalId: {
    openSearch: 'externalId',
    content: 'externalId',
  },
  externalTimestamp: {
    openSearch: 'externalTimestamp',
    content: 'externalTimestamp',
  },
  createdAt: {
    openSearch: 'createdAt',
    content: 'createdAt',
  },
  updatedAt: {
    openSearch: 'updatedAt',
    content: 'updatedAt',
  },
} as const;

export const SEARCH_SORT_KEYS = Object.keys(SEARCH_SORT_FIELDS) as Array<
  keyof typeof SEARCH_SORT_FIELDS
>;

type SearchSortKey = keyof typeof SEARCH_SORT_FIELDS;

// Per-engine fusion weights for mergeRankedLists' normalized-score-sum
// fusion (see that function for the mechanism). Values carried over
// as a starting point from the old reciprocal-rank-fusion regime, where
// they were empirically tuned via the search-tuning loop
// (lab/alan/search-tuning, see eval-history.jsonl):
//   weight=1 (unweighted hybrid): hit@1 64.7%, hit@3 88.2%
//   weight=2:                     hit@1 76.5%, hit@3 94.1%
//   weight=3:                     hit@1 82.4%, hit@3 94.1%  <- best
//   weight=4:                     hit@1 76.5%, hit@3 94.1%  (regressed)
// Those numbers measured RRF's weight/(RRF_K+rank) formula, not this
// fusion's weight*normalizedScore. Re-tuned against the current score-sum
// fusion (Nov 2026, Trello REsMh2fs) once vector search was actually working
// again (it had been silently failing under an undersized OpenSearch heap -
// the 3x was never re-validated for this fusion). With vector alive, weight 3
// made the vector list FLOOD keyword/identifier queries: min-max normalizes
// its clustered cosines so the top hits all land ~1.0, drowning precise
// lexical matches. Weight 1 balanced lexical + semantic across NL / keyword /
// identifier queries on the current corpus. 3 -> 1.
const TEXT_ENGINE_WEIGHT = 1;
const VECTOR_WEIGHT = 1;

// Identity-field boost tiers for searchOpenSearch()'s exact-match
// `should` clause against content.identities (see BaseContent.identities -
// sender/recipient/organizer/participant). Sits below the title boost
// (the cleanest, page-unique signal) but above the bare body/searchableText
// default - an identity match is a real but narrower signal than the
// document's own title matching. Not asserted as final - placeholder
// starting points for the tuning loop to adjust once it's running, same
// as TEXT_ENGINE_WEIGHT/VECTOR_WEIGHT above were before their values
// were empirically set.
const IDENTITY_BOOST_DEFAULT = 3;
const IDENTITY_BOOST_EMAIL_SHAPED = 6;

// A deliberately loose "does this look like an email address" check -
// used only to pick which of the two boost tiers above applies, never to
// gate whether the identities `should` clause runs at all (see
// searchOpenSearch() - a strict/gating check would false-negative on a
// bare local-part query like "jsmith", losing a real match rather than
// just under-boosting it).
function isEmailShaped(query: string): boolean {
  return /\S+@\S+\.\S+/.test(query);
}

// How many vector hits sharing the same near-duplicate chunk-text
// template are allowed into the final ranked list before the rest get
// skipped in favor of something different. Found via a 300-query tuning
// run against a real mailbox (2026-11-01): a one-off target document
// repeatedly lost to 4-5 near-identical copies of a *different* recurring
// template (5x "Check In For Your Upcoming Visit" burying a one-off
// appointment email; 5x copies of another recurring appointment notice
// burying an unrelated appointment email) - the
// template wasn't noise (each instance is a real, content-bearing
// appointment/payment confirmation), there were just too many of them
// occupying every slot. Capping per-template count, not excluding
// templates outright, keeps a couple of real instances visible while
// leaving room for whatever else the query should have surfaced.
const MAX_HITS_PER_TEMPLATE = 2;

// Turns a chunk's text into a signature for "is this the same recurring
// template as another chunk" - strips digits (the usual varying part:
// dates, order numbers, times) and whitespace differences, then keeps
// only the first 80 chars, since that's enough to distinguish genuinely
// different templates without being thrown off by a trailing detail
// that happens to differ.
function templateSignature(chunkText: string): string {
  return chunkText
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

// Recency-intent phrases ("most recent", "latest", "newest") get stripped
// before the query text ever reaches multi_match/tsquery/embedQuery -
// found via the first real tuning-loop run (lab/alan/search-tuning), not
// theoretical: "most recent DigitalOcean invoice" scored a completely
// unrelated "Here's your most recent Aetna claim" email at 63.05 vs the
// correct DigitalOcean invoice's 40.50, purely because "most"/"recent"
// are real English words BM25 matches literally - the Aetna email just
// happens to contain them verbatim in its title, while every DigitalOcean
// invoice (identical template every month) doesn't contain those words at
// all. Stripping the phrase restores the clean tie among the actual
// invoice emails, which the existing `externalTimestamp desc` sort
// tiebreak then correctly resolves to the newest one - confirmed by
// querying "DigitalOcean invoice" alone, which already works. This is a
// text-matching fix only: vector search has no temporal grounding either
// way (embedding "latest" doesn't make a model prefer newer documents),
// so recency-intent queries still rely on the sort tiebreak once the
// vector/text results are merged - a separate, harder problem than this
// fix addresses.
const RECENCY_INTENT_PATTERN = /\b(most recent|latest|newest)\b/gi;

function stripRecencyIntent(query: string): string {
  const stripped = query
    .replace(RECENCY_INTENT_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || query;
}

// Common English function words, used only to decide which adjacent query
// bigrams get a phrase boost in buildChunkPhraseShoulds - a bigram with a
// stopword on either side ("in the", "who are") matches almost everything
// and is pure noise, so it's skipped; only content-word adjacencies
// ("march hare") are rewarded. Not a general analysis stopword list (the
// index keeps these tokens); scoped to this one heuristic.
const BIGRAM_STOPWORDS = new Set<string>([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'been',
  'but',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'down',
  'for',
  'from',
  'had',
  'has',
  'have',
  'he',
  'her',
  'here',
  'his',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'me',
  'my',
  'no',
  'not',
  'of',
  'on',
  'or',
  'our',
  'out',
  'over',
  'she',
  'so',
  'than',
  'that',
  'the',
  'their',
  'then',
  'there',
  'they',
  'this',
  'to',
  'up',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
  'would',
  'you',
  'your',
]);

// Inputs

export interface SearchReadManyInput {
  q: string;
  inIds?: string[];
  ninIds?: string[];
  sortKey?: string;
  sortValue?: string | number;
  createdAtFrom?: Date;
  createdAtTo?: Date;
  updatedAtFrom?: Date;
  updatedAtTo?: Date;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  // Additive on top of the always-on text engines (DEFAULT_SEARCH_ENGINES) -
  // one kNN search per id, each against its own embedding_chunks_{id}
  // index (one index per config, forced by dense_vector's
  // fixed-dims-per-field constraint), fanned into the same merge as the
  // text engines. Omitted -> text-only; given -> BM25 + the single vector
  // search merged together.
  embeddingConfigId?: string;
  // Optional reranker applied as the final stage over the fused candidates
  // (see applyRerank). Omit for plain fusion order.
  rerankConfigId?: string;
  skip?: number;
  limit?: number;
  // When true, the response includes a `debug` field with the raw,
  // unfiltered query sent to each engine/vector index, plus a summary of
  // what actually ran and how it was merged. Off by default - building
  // and returning these isn't free (a vector search's raw request
  // includes the full query embedding array) and there's no reason to
  // pay that cost on the normal search path.
  debug?: boolean;
}

// Outputs

// One clause of an OpenSearch bool query (must, should, filter, must_not)
type QueryClause = Types.Common_QueryDsl.QueryContainer;

type DateRange = Types.Common_QueryDsl.DateRangeQuery;

// A range bound as OpenSearch takes it. A Date would be sent as this same
// ISO string anyway.
function dateMath(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

export interface SearchDebugInfo {
  engines: SearchEngine[];
  embeddingConfigId: string | null;
  mergeStrategy: 'normalized-score-fusion';
  rankedListCount: number;
  queries: {
    opensearch?: API.Search_Request;
    vector?: Array<{ embeddingConfigId: string; request: API.Search_Request }>;
  };
}

export interface SearchReadManyOutput {
  total: number;
  results: UserIntegrationContent[];
  debug?: SearchDebugInfo;
}

interface EngineSearchResult {
  total: number;
  results: UserIntegrationContent[];
  // This engine's own raw relevance score per result id (ts_rank, BM25
  // `_score`) - needed by mergeRankedLists' score-normalized fusion, not
  // just rank position. See mergeRankedLists for why.
  scores: Record<string, number>;
  debugQuery?: API.Search_Request;
}

// Service

// Who a search acts for, and which of search's methods decides what they
// reach (search.results for search, search.rag for searchForRag)
interface SearchAccess {
  caller: Caller;
  method: 'search' | 'searchForRag';
}

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(UserIntegrationContentEntity)
    private readonly contentRepository: Repository<UserIntegrationContentEntity>,
    @Inject('OPENSEARCH_CLIENT')
    private readonly openSearchClient: Client,
    private readonly embeddingConfigService: EmbeddingConfigService,
    private readonly embeddingOpenSearchService: EmbeddingOpenSearchService,
    private readonly rerankConfigService: RerankConfigService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  /**
   * What a search may return: the content of the caller's own integrations,
   * plus every integration shared with a team holding the search grant's
   * `.others` form (Trello 8rgMr2wW). OpenSearch can't run secure()'s SQL,
   * so this is the same rule turned into a list of integration ids.
   */
  private async readOrganizationScope(
    access: SearchAccess,
  ): Promise<{ userIntegrationIds: string[] }> {
    const userIntegrationIds = await reachableUserIntegrationIds(
      this.contentRepository.manager,
      access.caller,
      searchRecipe,
      access.method,
    );
    return { userIntegrationIds };
  }

  /**
   * Convert UserIntegrationContentEntity to UserIntegrationContent domain object
   * @param entity - The content entity from database
   * @returns Plain content object matching UserIntegrationContent interface
   */
  private toContent(
    entity: UserIntegrationContentEntity,
  ): UserIntegrationContent {
    return {
      id: entity.id,
      userId: entity.userId,
      userIntegrationId: entity.userIntegrationId,
      integrationDomain: entity.integrationDomain,
      integrationVersion: entity.integrationVersion,
      content: entity.content,
      contentSize: entity.contentSize,
      externalId: entity.externalId,
      externalTimestamp: entity.externalTimestamp,
      searchableText: entity.searchableText,
      // Vector hits have no lexical match to highlight around - see
      // searchOpenSearch for where snippet is actually computed.
      snippet: '',
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private getSort(values: SearchReadManyInput): {
    key: SearchSortKey;
    direction: 'ASC' | 'DESC';
  } | null {
    if (!values.sortKey && !values.sortValue) {
      return null;
    }

    if (!values.sortKey || !values.sortValue) {
      throw new BadRequestException(
        'sortKey and sortValue must be provided together',
      );
    }

    if (!SEARCH_SORT_KEYS.includes(values.sortKey as SearchSortKey)) {
      throw new BadRequestException(`Unsupported sort key: ${values.sortKey}`);
    }

    return {
      key: values.sortKey as SearchSortKey,
      direction:
        values.sortValue === 'asc' || values.sortValue === 1 ? 'ASC' : 'DESC',
    };
  }

  private compareContentValues(
    a: UserIntegrationContent,
    b: UserIntegrationContent,
    key: SearchSortKey,
    direction: 'ASC' | 'DESC',
  ): number {
    const field = SEARCH_SORT_FIELDS[key].content;
    const aValue = a[field] ?? null;
    const bValue = b[field] ?? null;

    if (aValue === bValue) {
      return 0;
    }

    if (aValue === null) {
      return 1;
    }

    if (bValue === null) {
      return -1;
    }

    const comparison =
      aValue instanceof Date && bValue instanceof Date
        ? aValue.getTime() - bValue.getTime()
        : aValue < bValue
          ? -1
          : 1;

    return direction === 'ASC' ? comparison : -comparison;
  }

  /**
   * createdAtFrom/createdAtTo (against externalTimestamp) and
   * updatedAtFrom/updatedAtTo (against updatedAt) as an in-memory safety
   * net applied after hydration, not just at each engine's own query
   * level. searchOpenSearch() already applies both at the query level
   * (so this is redundant-but-harmless there), but searchOpenSearchChunks()
   * applies neither - its index has no externalTimestamp field at all,
   * and doesn't filter by updatedAt either - and vector hits never carry
   * these fields until hydrated post-search anyway. Since
   * DEFAULT_SEARCH_ENGINES always includes OPENSEARCH_CHUNKS now (no more
   * caller-selectable engines - see Trello card QYTBsIfA), a date-filtered
   * search would otherwise leak out-of-range chunk matches into every
   * result, not just an opt-in combined-engine edge case.
   */
  private passesDateFilters(
    content: UserIntegrationContent,
    values: SearchReadManyInput,
  ): boolean {
    if (values.createdAtFrom || values.createdAtTo) {
      if (!content.externalTimestamp) {
        return false;
      }
      if (
        values.createdAtFrom &&
        content.externalTimestamp < values.createdAtFrom
      ) {
        return false;
      }
      if (
        values.createdAtTo &&
        content.externalTimestamp > values.createdAtTo
      ) {
        return false;
      }
    }

    if (values.updatedAtFrom || values.updatedAtTo) {
      if (values.updatedAtFrom && content.updatedAt < values.updatedAtFrom) {
        return false;
      }
      if (values.updatedAtTo && content.updatedAt > values.updatedAtTo) {
        return false;
      }
    }

    return true;
  }

  /**
   * Phrase/adjacency `should` clauses for a query against a chunkText-style
   * field. A single whole-query `match_phrase` is the only phrase signal the
   * chunk engine had, and it goes inert the moment a query mixes a scope word
   * with a content phrase: "qi march hare" never appears contiguously, so the
   * "march hare" adjacency that actually identifies the target document earned
   * no boost at all, and the target fell out of the candidate pool entirely
   * (outscored by the thousands of chunks that merely share the common tokens
   * "qi"/"march"; "hare" is rare but a flat OR match drowns it). Confirmed in
   * the search lab: query "march hare" ranked the right QI episode #1, but
   * "qi march hare" dropped it below the top 100 - before the reranker could
   * ever see it.
   *
   * Fix: in addition to the whole-query phrase (still the strongest signal,
   * boost 3, when the entire query is contiguous), reward every ADJACENT
   * CONTENT bigram (boost 2), so "march hare" within "qi march hare" scores.
   * Only for 3+ term queries - for 1-2 terms the whole-query phrase already
   * is the only adjacency, so their behavior is unchanged.
   *
   * Bigrams containing a stopword are skipped. A natural-language question
   * ("Who are the panelists in the QI episode with the muddled theme?") is
   * mostly stopword bigrams ("who are", "in the", "with the") that match
   * nearly every document; boosting those floods the candidate pool and
   * pushes the real (vector-retrieved) target out of the rerank window - in
   * measurement it dropped a #1 result to #112, at any boost. Filtering to
   * content bigrams keeps the discriminating adjacency ("march hare",
   * "muddled theme", "bill bailey") and drops the noise: validated across
   * the testset/eval20/hardset eval sets (QI-KW 0 -> #1, eval20 unchanged,
   * hardset MRR 0.533 -> 0.538, nothing lost). The query text is passed as
   * the phrase value, so OpenSearch's analyzer normalizes case/punctuation
   * the same way it does for the whole-query clause.
   */
  private buildChunkPhraseShoulds(
    query: string,
    field = 'chunkText',
  ): QueryClause[] {
    const shoulds: QueryClause[] = [
      { match_phrase: { [field]: { query, boost: 3 } } },
    ];

    const tokens = query.split(/\s+/).filter(Boolean);
    if (tokens.length > 2) {
      for (let i = 0; i < tokens.length - 1; i++) {
        const a = tokens[i];
        const b = tokens[i + 1];
        if (
          BIGRAM_STOPWORDS.has(a.toLowerCase()) ||
          BIGRAM_STOPWORDS.has(b.toLowerCase())
        ) {
          continue;
        }
        shoulds.push({
          match_phrase: { [field]: { query: `${a} ${b}`, boost: 2 } },
        });
      }
    }

    return shoulds;
  }

  private dispatchEngine(
    engine: SearchEngine,
    access: SearchAccess,
    values: SearchReadManyInput,
  ): Promise<EngineSearchResult> {
    switch (engine) {
      case SearchEngine.OPENSEARCH:
        return this.searchOpenSearch(access, values);
      case SearchEngine.OPENSEARCH_CHUNKS:
        return this.searchOpenSearchChunks(access, values);
      default:
        throw new Error(`Unsupported search engine: ${engine}`);
    }
  }

  /**
   * Merge results from any number of ranked lists - text engines
   * (OpenSearch, already full UserIntegrationContent[], in relevance
   * order) and vector searches (deduped-by-contentId id lists, also in
   * relevance order).
   *
   * Normalized-score-sum fusion, not reciprocal rank fusion (RRF, the
   * previous approach here): RRF combines purely by *rank position*
   * within each list (weight/(k+rank)), which discards how confident a
   * match actually was. That's a real defect, not a theoretical one - it
   * surfaced as old, low-relevance content occasionally outranking newer,
   * clearly-more-relevant content after fusion, because a handful of
   * near-tied, low-confidence vector hits (common for a broad query
   * against a batch of similar templated/newsletter-style content) could
   * occupy top rank positions and outvote one high-confidence text-engine
   * match, even though the text match's actual score said it was far
   * more relevant. Score magnitude is what should have decided that, and
   * RRF never looks at it.
   *
   * Since ts_rank, BM25 `_score`, and cosine similarity aren't on a
   * comparable absolute scale, each list's own scores are min-max
   * normalized to [0, 1] *within that list* before weighting - this is
   * the standard fix for combining differently-scaled rankers (zero-one
   * normalization / CombMNZ-style fusion from classical IR), and unlike
   * a recency tiebreak, it needs nothing from content itself (no date,
   * no metadata) - every engine always produces a query-time relevance
   * score for whatever it returns, regardless of content type, so this
   * works identically whether or not a given piece of content has a
   * meaningful externalTimestamp.
   *
   * `total` is the size of the deduped union of ids across all lists -
   * an improvement over the old "sum of each list's own total" (which
   * doesn't even make sense once k-nearest vector results, which have no
   * natural "total matches" concept, are one of the lists).
   */
  private mergeRankedLists(
    rankedLists: {
      ids: string[];
      scores: Record<string, number>;
      weight: number;
    }[],
    contentById: Map<string, UserIntegrationContent>,
    values: SearchReadManyInput,
  ): EngineSearchResult & { orderedIds: string[] } {
    const fusedScores = new Map<string, number>();

    for (const { ids, scores, weight } of rankedLists) {
      const rawScores = ids.map((id) => scores[id] ?? 0);
      const max = Math.max(...rawScores);
      const min = Math.min(...rawScores);
      const range = max - min;

      ids.forEach((id, index) => {
        // range === 0 means every item in this particular list scored
        // identically (common for a single-hit list) - there's no
        // spread to normalize, so treat all of them as fully
        // contributing rather than dividing by zero or arbitrarily
        // picking a tiebreak.
        const normalized = range === 0 ? 1 : (rawScores[index] - min) / range;
        fusedScores.set(id, (fusedScores.get(id) ?? 0) + weight * normalized);
      });
    }

    const sortedIds = Array.from(fusedScores.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    const sort = this.getSort(values);
    if (sort) {
      sortedIds.sort((a, b) => {
        const aContent = contentById.get(a);
        const bContent = contentById.get(b);

        if (!aContent || !bContent) {
          return 0;
        }

        return this.compareContentValues(
          aContent,
          bContent,
          sort.key,
          sort.direction,
        );
      });
    }

    const skip = values.skip ?? 0;
    const limit = values.limit ?? 10;

    const results = sortedIds
      .slice(skip, skip + limit)
      .map((id) => contentById.get(id))
      .filter((content): content is UserIntegrationContent => Boolean(content));

    return {
      total: sortedIds.length,
      results,
      scores: Object.fromEntries(fusedScores),
      // Full fused order (pre-pagination) so the rerank stage in search()
      // can reorder the top candidate window before the skip/limit slice.
      orderedIds: sortedIds,
    };
  }

  /**
   * Final rerank stage for search results. Reorders the top `candidateWindow`
   * of the fused candidate list (orderedIds) by BLENDING the cross-encoder's
   * relevance with the fusion score (see RERANK_BLEND_ALPHA_DEFAULT), then
   * applies the real skip/limit page slice. Passage-level: each candidate
   * is represented by its best-matching chunk from the chunk index, falling
   * back to a truncated slice of searchableText only when a candidate has
   * no chunk hit - never the full (possibly truncated) document, since
   * truncating past the winning passage defeats the point of reranking. The
   * tail below the window keeps fusion order. rerank_config.topN is not
   * applied here - search reorders and keeps the whole result set
   * (pagination owns limit); topN is a summary-stage concern.
   */
  private async applyRerank(
    access: SearchAccess,
    values: SearchReadManyInput,
    rerankConfig: RerankConfig,
    candidateWindow: number,
    orderedIds: string[],
    fusedScores: Record<string, number>,
    contentById: Map<string, UserIntegrationContent>,
    skip: number,
    limit: number,
  ): Promise<UserIntegrationContent[]> {
    const windowIds = orderedIds.slice(0, candidateWindow);
    if (windowIds.length === 0) {
      return orderedIds
        .slice(skip, skip + limit)
        .map((id) => contentById.get(id))
        .filter((c): c is UserIntegrationContent => Boolean(c));
    }

    const passages = await this.getBestPassages(access, values.q, windowIds);

    const documents = windowIds.map((id) => {
      const chunk = passages.get(id);
      if (chunk) {
        return chunk;
      }
      const content = contentById.get(id);
      const fallback =
        content?.searchableText ||
        content?.content?.body ||
        content?.content?.title ||
        '';
      return fallback.slice(0, RERANK_FALLBACK_MAX_CHARS);
    });

    const rerankResults = await rerank(
      rerankConfig.provider,
      { apiKey: rerankConfig.apiKey },
      { model: rerankConfig.model, baseUrl: rerankConfig.baseUrl },
      values.q,
      documents,
      { signal: AbortSignal.timeout(RERANK_SEARCH_TIMEOUT_MS) },
    );

    // Blend the reranker's relevance with the fusion score rather than letting
    // the reranker fully override fusion order (see RERANK_BLEND_ALPHA_DEFAULT).
    const blendAlpha = process.env.RERANK_BLEND_ALPHA
      ? Number(process.env.RERANK_BLEND_ALPHA)
      : RERANK_BLEND_ALPHA_DEFAULT;

    const rerankScoreById = new Map<string, number>();
    for (const result of rerankResults) {
      const id = windowIds[result.index];
      if (id) {
        rerankScoreById.set(id, result.relevanceScore);
      }
    }

    // Both scores live on different scales (fused normalized-score-sum vs the
    // cross-encoder's own range), so min-max normalize each WITHIN the window
    // before combining.
    const normalizer = (xs: number[]): ((v: number) => number) => {
      const max = Math.max(...xs);
      const min = Math.min(...xs);
      const range = max - min;
      return (v: number) => (range === 0 ? 1 : (v - min) / range);
    };

    // A doc the reranker didn't score (shouldn't happen) gets the lowest
    // observed rerank score, so it can't be lifted by the rerank term but its
    // fusion term still places it.
    const minRerank = rerankResults.length
      ? Math.min(...rerankResults.map((r) => r.relevanceScore))
      : 0;
    const normFusion = normalizer(windowIds.map((id) => fusedScores[id] ?? 0));
    const normRerank = normalizer(
      windowIds.map((id) => rerankScoreById.get(id) ?? minRerank),
    );

    const blendedScore = (id: string): number =>
      blendAlpha * normRerank(rerankScoreById.get(id) ?? minRerank) +
      (1 - blendAlpha) * normFusion(fusedScores[id] ?? 0);

    const reorderedWindow = [...windowIds].sort(
      (a, b) => blendedScore(b) - blendedScore(a),
    );

    const reordered = [
      ...reorderedWindow,
      ...orderedIds.slice(candidateWindow),
    ];

    return reordered
      .slice(skip, skip + limit)
      .map((id) => contentById.get(id))
      .filter((c): c is UserIntegrationContent => Boolean(c));
  }

  /**
   * Best-matching chunk per document for a query, from the chunk index in
   * one collapsed query. Gives the reranker a real passage per candidate
   * rather than truncated document text. Returns contentId -> chunkText; a
   * document with no chunk match is simply absent (caller falls back to
   * searchableText). Mirrors searchOpenSearchChunks' matcher.
   */
  private async getBestPassages(
    access: SearchAccess,
    query: string,
    contentIds: string[],
  ): Promise<Map<string, string>> {
    const passages = new Map<string, string>();
    if (contentIds.length === 0) {
      return passages;
    }

    const scope = await this.readOrganizationScope(access);

    const request: API.Search_Request = {
      index: CONTENT_CHUNKS_INDEX,
      body: {
        from: 0,
        size: contentIds.length,
        query: {
          bool: {
            must: [{ match: { chunkText: query } }],
            // Same adjacency-aware phrase boost as the chunk engine, so the
            // passage picked to represent a document is the one that actually
            // contains the content phrase, not whatever the common tokens
            // matched (see buildChunkPhraseShoulds).
            should: this.buildChunkPhraseShoulds(query),
            filter: [
              { terms: { userIntegrationId: scope.userIntegrationIds } },
              { terms: { contentId: contentIds } },
            ],
          },
        },
        collapse: { field: 'contentId' },
        _source: ['contentId', 'chunkText'],
      },
    };

    const { body: response } = await this.openSearchClient.search(request);

    for (const hit of response.hits.hits) {
      const source = hit._source as
        { contentId?: string; chunkText?: string } | undefined;
      if (
        source?.contentId &&
        typeof source.chunkText === 'string' &&
        !passages.has(source.contentId)
      ) {
        passages.set(source.contentId, source.chunkText);
      }
    }

    return passages;
  }

  /**
   * Search content records across one or more engines, with full-text
   * search and optional filtering. Stays the single generic entry point
   * and owns the top-level logging - per-engine logging lives inside each
   * strategy method.
   * @param userId - Current user ID (for security filtering)
   * @param values - Input parameters including search query, filters, engines, and pagination
   * @returns Object containing total count and array of content domain objects
   */
  async search(
    caller: Caller,
    values: SearchReadManyInput,
    // Which grant decides whose content is searched: search.results, or
    // search.rag when searchForRag calls this
    method: SearchAccess['method'] = 'search',
  ): Promise<SearchReadManyOutput> {
    const access: SearchAccess = { caller, method };
    const context = {
      module: 'SearchService',
      method: 'search',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(access.caller),
      query: values.q,
    };

    this.logger.logWithContext(
      searchLogs.searchStarting.replace({ query: values.q }),
      context,
    );

    try {
      // Always fans out to both text engines (see DEFAULT_SEARCH_ENGINES) -
      // the optional single vector search is orthogonal and purely additive.
      const engines = DEFAULT_SEARCH_ENGINES;
      const embeddingConfigId = values.embeddingConfigId;

      const originalSkip = values.skip ?? 0;
      const originalLimit = values.limit ?? 10;

      // Rerank is the final stage over the fused candidates. Load the config
      // up front (only when requested and no explicit sort overrides
      // relevance order) so we know the candidate window - it decides how
      // many candidates each engine must return. Any problem loading it is
      // non-fatal: log and fall back to plain fusion order, since reranking
      // is an enhancement that must never break search.
      const sort = this.getSort(values);
      let rerankConfig: RerankConfig | null = null;
      if (values.rerankConfigId && !sort) {
        try {
          rerankConfig =
            await this.rerankConfigService.readOneWithCredentialsForUser(
              access.caller,
              values.rerankConfigId,
            );
        } catch (error) {
          this.logger.errorWithContext(
            searchLogs.rerankConfigSkipped.replace({
              rerankConfigId: values.rerankConfigId,
              error: error instanceof Error ? error.message : String(error),
            }),
            error instanceof Error ? error.stack || '' : String(error),
            context,
          );
          rerankConfig = null;
        }
      }

      const candidateWindow = rerankConfig
        ? Math.min(
            rerankConfig.candidateLimit ?? RERANK_DEFAULT_CANDIDATE_LIMIT,
            RERANK_MAX_CANDIDATE_LIMIT,
          )
        : 0;

      // Each engine fetches from offset 0; it must return enough candidates
      // to cover both the rerank window and the requested page (see
      // mergeRankedLists). Without reranking this is exactly the old
      // skip+limit, so non-reranked search is unchanged.
      const fetchSize = Math.max(candidateWindow, originalSkip + originalLimit);

      // See stripRecencyIntent() - only the text actually sent to each
      // engine's matching logic changes; `values` itself (and everything
      // else derived from it below: debug info, logging context) keeps the
      // original query the user typed. skip/limit are overridden to pull the
      // full candidate pool from offset 0; the real pagination slice happens
      // after the (optional) rerank, below.
      const matchValues: SearchReadManyInput = {
        ...values,
        q: stripRecencyIntent(values.q),
        skip: 0,
        limit: fetchSize,
      };

      const [engineResults, vectorResults] = await Promise.all([
        Promise.all(
          engines.map((engine) =>
            this.dispatchEngine(engine, access, matchValues),
          ),
        ),
        Promise.all(
          embeddingConfigId
            ? [this.searchVectorConfig(access, embeddingConfigId, matchValues)]
            : [],
        ),
      ]);

      // Always fuses - DEFAULT_SEARCH_ENGINES is a fixed two-engine array,
      // so there's never a single-text-engine case to fast-path anymore
      // (see Trello card QYTBsIfA). Every engine returns its own top
      // skip+limit candidates from offset 0, not a pre-sliced page (see
      // searchOpenSearch()/searchOpenSearchChunks()) - mergeRankedLists is
      // what actually slices to skip+limit.
      const contentById = new Map<string, UserIntegrationContent>();
      const rankedLists: {
        ids: string[];
        scores: Record<string, number>;
        weight: number;
      }[] = [];

      for (const engineResult of engineResults) {
        // Filtered through passesDateFilters() here too, not just for
        // vector below - searchOpenSearchChunks() applies neither
        // createdAtFrom/createdAtTo nor updatedAtFrom/updatedAtTo at the
        // query level (see that method's comment), so without this an
        // out-of-range document would still leak in via that engine.
        // Redundant-but-harmless for searchOpenSearch(), which already
        // applies both server-side.
        const filteredResults = engineResult.results.filter((result) =>
          this.passesDateFilters(result, values),
        );
        rankedLists.push({
          ids: filteredResults.map((result) => result.id),
          scores: engineResult.scores,
          weight: TEXT_ENGINE_WEIGHT,
        });
        for (const result of filteredResults) {
          // Keep the first engine's entry, but let a later engine fill in
          // a missing snippet. Both text engines compute one now
          // (searchOpenSearch() on the whole document, searchOpenSearchChunks()
          // on the matching chunk), but either can come back empty - e.g.
          // the whole-document highlighter has nothing to mark when only
          // the chunk engine's phrase/bigram match found the document.
          // Vector hydration below still goes through toContent() with
          // snippet: '' and never overwrites.
          const existing = contentById.get(result.id);
          if (!existing) {
            contentById.set(result.id, result);
          } else if (!existing.snippet && result.snippet) {
            contentById.set(result.id, {
              ...existing,
              snippet: result.snippet,
            });
          }
        }
      }

      const missingIds = new Set<string>();
      for (const vectorResult of vectorResults) {
        for (const contentId of vectorResult.contentIds) {
          if (!contentById.has(contentId)) {
            missingIds.add(contentId);
          }
        }
      }

      // Vector hits only carry contentId/chunkText/score, not the full
      // content record - hydrate whatever wasn't already fetched by a
      // text engine in one batch query.
      if (missingIds.size > 0) {
        const { userIntegrationIds } = await this.readOrganizationScope(access);
        const missingEntities = await this.contentRepository.find({
          where: {
            id: In(Array.from(missingIds)),
            userIntegrationId: In(userIntegrationIds),
          },
        });
        for (const entity of missingEntities) {
          contentById.set(entity.id, this.toContent(entity));
        }
      }

      // createdAtFrom/createdAtTo/updatedAtFrom/updatedAtTo can't be
      // applied inside searchVectorConfig's own OpenSearch query - the
      // chunk index has no externalTimestamp field at all, and doesn't
      // filter by updatedAt either (see that function's comment). Applied
      // here instead via the same passesDateFilters() used for text
      // engines above, now that every vector hit's content record is
      // hydrated, before it ever reaches the merge - a vector hit outside
      // the requested range must not survive fusion just because the
      // filter couldn't run at its source.
      for (const vectorResult of vectorResults) {
        const ids = vectorResult.contentIds.filter((contentId) => {
          const content = contentById.get(contentId);
          return content ? this.passesDateFilters(content, values) : false;
        });

        rankedLists.push({
          ids,
          scores: vectorResult.scores,
          weight: VECTOR_WEIGHT,
        });
      }

      const merged = this.mergeRankedLists(rankedLists, contentById, values);
      // mergeRankedLists' own total is the deduped-candidate-pool size
      // (sortedIds.length) - deliberately so for vector results, which
      // have no real "total matches" concept (see that method's doc
      // comment). But when one or more TEXT engines are involved, each
      // one already reports its own true corpus-wide match count
      // (unlike k-NN) - the fused total should never be smaller than
      // the largest of those, or a broad query ends up reporting a
      // tiny, wrong total just because the candidate pool each engine
      // contributed was capped to skip+limit. Max, not sum - the two
      // text engines' matches overlap heavily (same documents, two
      // ranking strategies), so summing would double-count.
      //
      // Only trusted when no date filter is active, though: an engine's
      // own .total counts whatever IT matched before passesDateFilters()
      // ever ran (searchOpenSearchChunks() can't filter by date at the
      // query level at all), so it can overcount once that filter trims
      // the real candidate pool - merged.total (computed from the
      // already-filtered ids) is the only reliable number in that case.
      //
      // Only SearchEngine.OPENSEARCH's own .total is trusted for this
      // heuristic at all, date filter or not - searchOpenSearchChunks()'s
      // .total counts matched CHUNK documents pre-collapse, not distinct
      // parent documents (see that method's own comment), so it can
      // overcount a real document total even with no date filter and no
      // skip/limit capping in play (one document producing several
      // chunks inflates it directly). merged.total is always correct
      // here since it's deduped by contentId regardless of which
      // engine(s) contributed.
      const hasDateFilter = Boolean(
        values.createdAtFrom ||
        values.createdAtTo ||
        values.updatedAtFrom ||
        values.updatedAtTo,
      );
      const plainOpenSearchTotal = engines.reduce(
        (max, engine, index) =>
          engine === SearchEngine.OPENSEARCH
            ? Math.max(max, engineResults[index].total)
            : max,
        0,
      );
      const textEngineMaxTotal = hasDateFilter ? 0 : plainOpenSearchTotal;
      const total = Math.max(merged.total, textEngineMaxTotal);

      // Final stage: rerank the top candidate window and reorder it, then
      // paginate. merged.results is the fusion-order page (sliced by the
      // real skip/limit inside mergeRankedLists) - the fallback used both
      // when no rerank is configured and when a reranker call fails, so a
      // rerank problem never breaks search.
      let results = merged.results;
      if (rerankConfig) {
        try {
          results = await this.applyRerank(
            access,
            values,
            rerankConfig,
            candidateWindow,
            merged.orderedIds,
            merged.scores,
            contentById,
            originalSkip,
            originalLimit,
          );
          this.logger.logWithContext(
            searchLogs.rerankApplied.replace({
              window: Math.min(candidateWindow, merged.orderedIds.length),
              rerankConfigId: rerankConfig.id,
            }),
            context,
          );
        } catch (error) {
          this.logger.errorWithContext(
            searchLogs.rerankFailed.replace({
              rerankConfigId: rerankConfig.id,
              error: error instanceof Error ? error.message : String(error),
            }),
            error instanceof Error ? error.stack || '' : String(error),
            context,
          );
          results = merged.results;
        }
      }

      // Assembled from the debugQuery each strategy already captured
      // above (only populated when values.debug is set) - not a second
      // pass, just collecting what's already in hand. See
      // SearchReadManyInput.debug.
      let debug: SearchDebugInfo | undefined;
      if (values.debug) {
        const queries: SearchDebugInfo['queries'] = {};

        engines.forEach((engine, index) => {
          const debugQuery = engineResults[index].debugQuery;
          if (!debugQuery) {
            return;
          }
          if (engine === SearchEngine.OPENSEARCH) {
            queries.opensearch = debugQuery;
          }
        });

        if (vectorResults.length > 0) {
          queries.vector = vectorResults.map((vectorResult) => ({
            embeddingConfigId: vectorResult.embeddingConfigId,
            request: vectorResult.debugQuery ?? {},
          }));
        }

        debug = {
          engines,
          embeddingConfigId: embeddingConfigId ?? null,
          mergeStrategy: 'normalized-score-fusion',
          rankedListCount: engineResults.length + vectorResults.length,
          queries,
        };
      }

      this.logger.logWithContext(
        searchLogs.searchComplete.replace({ count: total }),
        context,
      );

      return {
        total,
        results,
        debug,
      };
    } catch (error) {
      this.logger.errorWithContext(
        searchLogs.searchUnexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Retrieval for the summary feature (GET /search/rag). GET /search/results
   * returns whole documents in page order; a summary instead wants only the
   * top few, most-relevant *passages*, so the model summarizes the best
   * material rather than a page of truncated documents stuffed in by rank.
   *
   * Runs the exact same fused + (optionally) reranked retrieval as search()
   * - so it inherits the reranker's candidate window - but decoupled from
   * the UI page: always from offset 0, capped to the top K. K is the
   * selected rerank_config's topN when one is given (topN is deliberately a
   * summary-stage knob - search() never applies it, pagination owns
   * /search's count), else SEARCH_RAG_DEFAULT_TOP_K, hard-capped at
   * SEARCH_RAG_MAX_TOP_K. Each returned result carries its best-matching
   * chunk from the chunk index (the same passage the reranker scores on);
   * a result with no chunk match comes back with passage: null and the
   * caller falls back to its searchableText.
   */
  async searchForRag(
    caller: Caller,
    values: SearchReadManyInput,
  ): Promise<{
    total: number;
    items: { content: UserIntegrationContent; passage: string | null }[];
  }> {
    const access: SearchAccess = { caller, method: 'searchForRag' };
    let topK = SEARCH_RAG_DEFAULT_TOP_K;
    if (values.rerankConfigId) {
      try {
        const rerankConfig =
          await this.rerankConfigService.readOneWithCredentialsForUser(
            access.caller,
            values.rerankConfigId,
          );
        if (rerankConfig.topN) {
          topK = rerankConfig.topN;
        }
      } catch {
        // Non-fatal: search() loads the same config and logs the failure,
        // then falls back to fusion order. Here we just keep the default K.
      }
    }
    topK = Math.min(topK, SEARCH_RAG_MAX_TOP_K);

    // search() applies the reranker over its candidateLimit window when a
    // rerankConfigId is present, so these K are the reranked best - not just
    // the fusion-order top K. Force offset 0 / limit K regardless of any
    // page skip/limit the caller passed through.
    const { total, results } = await this.search(
      caller,
      {
        ...values,
        skip: 0,
        limit: topK,
        debug: false,
      },
      'searchForRag',
    );

    const passages = await this.getBestPassages(
      access,
      values.q,
      results.map((result) => result.id),
    );

    return {
      total,
      items: results.map((content) => ({
        content,
        passage: passages.get(content.id) ?? null,
      })),
    };
  }

  /**
   * OpenSearch search strategy - plain multi_match against
   * searchableText, filtered by userId and the same integration in/nin
   * filters.
   */
  private async searchOpenSearch(
    access: SearchAccess,
    values: SearchReadManyInput,
  ): Promise<EngineSearchResult> {
    const context = {
      module: 'SearchService',
      method: 'searchOpenSearch',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(access.caller),
      query: values.q,
    };

    this.logger.logWithContext(
      searchLogs.opensearchSearchStarting.replace({ query: values.q }),
      context,
    );

    try {
      // Explicit mapping (see
      // migrations/opensearch/1793367900000-create-user-integration-content-mapping.ts)
      // maps userId/userIntegrationId as plain `keyword`, not `text` with
      // a `.keyword` subfield - they're never full-text searched, only
      // filtered via exact term/terms, so no analyzed sibling exists to
      // route around.
      const scope = await this.readOrganizationScope(access);
      const filter: QueryClause[] = [
        { terms: { userIntegrationId: scope.userIntegrationIds } },
      ];

      if (values.createdAtFrom || values.createdAtTo) {
        const range: DateRange = {};
        if (values.createdAtFrom) {
          range.gte = dateMath(values.createdAtFrom);
        }
        if (values.createdAtTo) {
          range.lte = dateMath(values.createdAtTo);
        }
        filter.push({ range: { externalTimestamp: range } });
      }

      if (values.updatedAtFrom || values.updatedAtTo) {
        const range: DateRange = {};
        if (values.updatedAtFrom) {
          range.gte = dateMath(values.updatedAtFrom);
        }
        if (values.updatedAtTo) {
          range.lte = dateMath(values.updatedAtTo);
        }
        filter.push({ range: { updatedAt: range } });
      }

      if (values.inIds?.length) {
        filter.push({ ids: { values: values.inIds } });
      }

      if (values.inUserIntegrationIds?.length) {
        filter.push({
          terms: { userIntegrationId: values.inUserIntegrationIds },
        });
      }

      const mustNot: QueryClause[] = [];
      if (values.ninUserIntegrationIds?.length) {
        mustNot.push({
          terms: { userIntegrationId: values.ninUserIntegrationIds },
        });
      }
      if (values.ninIds?.length) {
        mustNot.push({ ids: { values: values.ninIds } });
      }

      const skip = values.skip ?? 0;
      const limit = values.limit ?? 10;

      // Built as its own value, not inline, so it can double as the
      // `debug=true` response field (see SearchReadManyInput.debug) - the
      // exact request object sent below, not a reconstruction.
      //
      // from: 0, size: skip + limit - NOT from: skip, size: limit. This
      // method's own ranking is only the final answer in the fast path
      // (exactly one text engine, no vector) - when fused with another
      // engine (see search()'s merge path / mergeRankedLists), applying
      // `skip` here would ask OpenSearch for THIS engine's own ranks
      // skip..skip+limit-1, which has nothing to do with where those
      // documents land in the FUSED order. Confirmed the hard way: once
      // the frontend started requesting two text engines together
      // (opensearch + opensearch_chunks), page 2+ came back empty/wrong
      // and `total` collapsed to the tiny deduped-candidate-pool size,
      // because each engine was independently paginating its own
      // ranking instead of handing mergeRankedLists the full top
      // skip+limit candidates to re-rank globally. Over-fetching from
      // the top and slicing once, after fusion, is the same pattern
      // searchVectorConfig() already uses (`k: (skip + limit) * 4`) -
      // see search()'s fast-path branch for where the single-engine
      // case's final slice now happens instead.
      //
      // track_total_hits: true - without it OpenSearch caps hits.total
      // at 10000 with relation "gte" once a broad query matches more
      // than that, and this code was reading .value as if it were exact
      // - confirmed in production logs reporting literally "10000
      // total" for an ordinary query. Exact counting is cheap enough at
      // this corpus size to just always ask for it.
      const request: API.Search_Request = {
        index: USER_INTEGRATION_CONTENT_INDEX,
        body: {
          from: 0,
          size: skip + limit,
          track_total_hits: true,
          query: {
            bool: {
              must: [
                {
                  multi_match: {
                    query: values.q,
                    // Boosted by specificity: title is the cleanest,
                    // page-unique signal (crawled pages share a large nav/
                    // sidebar boilerplate block across their body/
                    // searchableText, which otherwise makes a generic query
                    // match on some *other* page's nav mention rather than
                    // the actual target page - see search-tuning loop
                    // iteration 1, lab/alan/search-tuning/eval-history.jsonl).
                    fields: [
                      'content.title^2',
                      'searchableText',
                      'content.body',
                    ],
                  },
                },
              ],
              // Additive, not gating - a query that happens to also be a
              // substring of someone's email address still needs the
              // `must` multi_match above to match for the doc to appear at
              // all. `term`, never `match` - identities.value is `keyword`
              // with no analyzer, exact-or-nothing by design (see
              // BaseContent.identities / the mapping migration) - an
              // analyzed match would reintroduce the exact "boss@example.com"
              // -> "boss"/"example"/"com" tokenization problem this field
              // exists to avoid. Lowercased to match how identities.value
              // is written (see Gmail's/Calendar's toContent()).
              should: [
                {
                  nested: {
                    path: 'content.identities',
                    query: {
                      term: {
                        'content.identities.value': values.q.toLowerCase(),
                      },
                    },
                    boost: isEmailShaped(values.q)
                      ? IDENTITY_BOOST_EMAIL_SHAPED
                      : IDENTITY_BOOST_DEFAULT,
                  },
                },
              ],
              filter,
              must_not: mustNot,
            },
          },
          sort: ((): Types.Common.Sort => {
            const sort = this.getSort(values);
            return sort
              ? [
                  {
                    [SEARCH_SORT_FIELDS[sort.key].openSearch]: {
                      order:
                        sort.direction.toLowerCase() as Types.Common.SortOrder,
                    },
                  },
                ]
              : [
                  { _score: { order: 'desc' } },
                  { externalTimestamp: { order: 'desc' } },
                ];
          })(),
          // Single best fragment around the match, from whichever field
          // actually matched - exported as `snippet` below. no_match_size: 0
          // means no fragment at all (not a fallback slice of the field)
          // when this field didn't contribute to the match.
          highlight: {
            number_of_fragments: 1,
            fragment_size: 200,
            no_match_size: 0,
            fields: {
              searchableText: {},
              'content.body': {},
            },
          },
        },
      };

      // The OpenSearch client wraps every response in {body, statusCode,
      // headers} - unlike the Elasticsearch 8.x client this replaced,
      // which returned the body directly.
      const { body: response } = await this.openSearchClient.search(request);

      const total =
        typeof response.hits.total === 'number'
          ? response.hits.total
          : (response.hits.total?.value ?? 0);

      const scores: Record<string, number> = {};

      const results: UserIntegrationContent[] = response.hits.hits.map(
        (hit) => {
          const source = hit._source as ContentDocument;
          const highlight = hit.highlight as
            Record<string, string[]> | undefined;
          const snippet =
            highlight?.searchableText?.[0] ??
            highlight?.['content.body']?.[0] ??
            '';

          scores[hit._id as string] = hit._score ?? 0;

          return {
            id: hit._id as string,
            userId: source.userId,
            userIntegrationId: source.userIntegrationId,
            integrationDomain: source.integrationDomain,
            integrationVersion: source.integrationVersion,
            content: source.content,
            contentSize: source.contentSize,
            externalId: source.externalId,
            externalTimestamp: source.externalTimestamp
              ? new Date(source.externalTimestamp)
              : null,
            searchableText: source.searchableText,
            snippet,
            createdAt: new Date(source.createdAt),
            updatedAt: new Date(source.updatedAt),
          };
        },
      );

      this.logger.logWithContext(
        searchLogs.opensearchSearchComplete.replace({ count: total }),
        context,
      );

      return {
        total,
        results,
        scores,
        debugQuery: values.debug ? request : undefined,
      };
    } catch (error) {
      this.logger.errorWithContext(
        searchLogs.opensearchSearchFailed.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Chunk-based BM25 strategy (see SearchEngine.OPENSEARCH_CHUNKS).
   * Queries the chunk index (prose windows + extracted entities, built by
   * ContentChunkIndexerService) instead of the single-document content
   * index, and uses OpenSearch's native `collapse` to reassemble multiple
   * chunk hits per document into one hit, keeping the highest-scoring
   * chunk's score and dropping the rest - the OpenSearch-native
   * equivalent of what the hand-rolled `seenContentIds` loop does for
   * vector search (see searchVectorConfig below), but as a query-time
   * feature rather than application code.
   *
   * `should` match_phrase on top of the baseline `must` match is
   * load-bearing, not decorative - confirmed the hard way testing this
   * directly against real data: a plain OR `match` on a natural query
   * like "meetings with Priya Raghunathan" scored generic stemmed words
   * ("meeting", "team") as highly as the actual name, burying the
   * intended match under unrelated documents that happened to share
   * common words. Rewarding the full contiguous phrase on top of the OR
   * baseline fixes that without losing OR's recall for queries that
   * don't contain their target as a literal phrase (most body-detail/
   * title queries).
   *
   * Like searchVectorConfig, the chunk index doesn't carry full content
   * (title/body/metadata/identities) or a date field - only chunkText and
   * the ids needed to re-associate a chunk with its parent - so this
   * hydrates full UserIntegrationContent rows from Postgres after
   * collapsing, same pattern as the vector hit hydration in search()
   * (here done inline since this engine's EngineSearchResult contract
   * requires already-hydrated results, unlike vector's separate
   * contentIds-only contract).
   */
  private async searchOpenSearchChunks(
    access: SearchAccess,
    values: SearchReadManyInput,
  ): Promise<EngineSearchResult> {
    const context = {
      module: 'SearchService',
      method: 'searchOpenSearchChunks',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(access.caller),
      query: values.q,
    };

    try {
      const scope = await this.readOrganizationScope(access);
      const filter: QueryClause[] = [
        { terms: { userIntegrationId: scope.userIntegrationIds } },
      ];
      const mustNot: QueryClause[] = [];

      if (values.inUserIntegrationIds?.length) {
        filter.push({
          terms: { userIntegrationId: values.inUserIntegrationIds },
        });
      }
      if (values.ninUserIntegrationIds?.length) {
        mustNot.push({
          terms: { userIntegrationId: values.ninUserIntegrationIds },
        });
      }
      // Filtered by contentId, not the chunk document's own _id - a
      // document can have many chunks, and inIds/ninIds mean the parent
      // UserIntegrationContent id, same as every other engine.
      if (values.inIds?.length) {
        filter.push({ terms: { contentId: values.inIds } });
      }
      if (values.ninIds?.length) {
        mustNot.push({ terms: { contentId: values.ninIds } });
      }

      const skip = values.skip ?? 0;
      const limit = values.limit ?? 10;

      // from: 0, size: skip + limit, track_total_hits - same reasoning
      // as searchOpenSearch() above: this engine's own ranking is only
      // the final answer in the fast path, so applying `skip` here
      // would paginate THIS engine's own order rather than handing the
      // full top skip+limit candidates to mergeRankedLists for a global
      // re-rank. One remaining imprecision even with track_total_hits:
      // `total` below counts matched CHUNK documents pre-collapse, not
      // distinct parent documents - an overcount, not the undercount
      // this fixes, and a much smaller discrepancy in practice (good
      // enough until this needs a cardinality aggregation instead).
      const request: API.Search_Request = {
        index: CONTENT_CHUNKS_INDEX,
        body: {
          from: 0,
          size: skip + limit,
          track_total_hits: true,
          query: {
            bool: {
              // No dedicated title-chunk boost clause - tried three
              // variants (plain `match` boost 2, `match_phrase` boost
              // 1.3, plain `match` boost 1.2) against the real golden
              // set and all three underperformed having no special
              // clause at all: any boost strong enough to help
              // title-type queries also let an unrelated document's
              // short, naturally BM25-inflated title chunk occasionally
              // outrank the actually-correct document for OTHER query
              // types, and `match_phrase` specifically never fired at
              // all since these queries are paraphrases, not literal
              // title substrings. Title chunks still exist in the index
              // and still compete on their own (inflated-but-unboosted)
              // BM25 merits - that alone is a net improvement over not
              // having them. See the Trello epic for the full before/after
              // numbers across all three attempts.
              must: [{ match: { chunkText: values.q } }],
              // Whole-query phrase + adjacent bigrams, so a content phrase
              // survives a leading/trailing scope word (see
              // buildChunkPhraseShoulds).
              should: this.buildChunkPhraseShoulds(values.q),
              filter,
              must_not: mustNot,
            },
          },
          collapse: { field: 'contentId' },
          // Best fragment of the matching chunk, exported as `snippet`.
          // Without this a document found only by this engine came back
          // with snippet: '' (toContent() computes none), so callers that
          // only see snippets - notably the agent - had no evidence the
          // match was real. With collapse, highlighting runs on each
          // contentId's top-scoring chunk, i.e. the chunk that matched.
          highlight: {
            number_of_fragments: 1,
            fragment_size: 200,
            no_match_size: 0,
            fields: { chunkText: {} },
          },
        },
      };

      const { body: response } = await this.openSearchClient.search(request);

      const total =
        typeof response.hits.total === 'number'
          ? response.hits.total
          : (response.hits.total?.value ?? 0);

      const contentIds: string[] = [];
      const scores: Record<string, number> = {};
      const snippets: Record<string, string> = {};
      for (const hit of response.hits.hits) {
        const contentId = (hit._source as ContentChunkDocument).contentId;
        contentIds.push(contentId);
        scores[contentId] = hit._score ?? 0;
        const highlight = hit.highlight as Record<string, string[]> | undefined;
        snippets[contentId] = highlight?.chunkText?.[0] ?? '';
      }

      const entities =
        contentIds.length > 0
          ? await this.contentRepository.find({
              where: {
                id: In(contentIds),
                userIntegrationId: In(scope.userIntegrationIds),
              },
            })
          : [];
      const contentById = new Map<string, UserIntegrationContent>(
        entities.map((entity) => [
          entity.id,
          { ...this.toContent(entity), snippet: snippets[entity.id] ?? '' },
        ]),
      );
      const results = contentIds
        .map((id) => contentById.get(id))
        .filter((content): content is UserIntegrationContent =>
          Boolean(content),
        );

      this.logger.logWithContext(
        `OpenSearch chunk search complete: ${total} total, ${results.length} hydrated`,
        context,
      );

      return {
        total,
        results,
        scores,
        debugQuery: values.debug ? request : undefined,
      };
    } catch (error) {
      this.logger.errorWithContext(
        `OpenSearch chunk search failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Vector search strategy - one call per requested embeddingConfigId,
   * each against its own embedding_chunks_{id} OpenSearch index (one
   * index per config, forced by knn_vector's fixed-dims-per-field
   * constraint - see plans/advanced-search-vector-embeddings.md). Loads
   * the config (ownership-checked - see
   * EmbeddingConfigService.readOneWithCredentialsForUser) to embed the
   * query text with that config's own provider/model, since a query
   * vector only means something relative to the space it was embedded
   * into.
   *
   * Returns a ranked, deduped-by-contentId list of ids rather than full
   * content - a single document can match on more than one chunk, and
   * the hit itself only carries chunk-level fields, not the full
   * UserIntegrationContent record (hydrated later in search()). Also
   * caps how many hits sharing the same recurring-template signature can
   * appear (see MAX_HITS_PER_TEMPLATE/templateSignature) - without this,
   * a handful of near-identical recurring documents (an appointment
   * series, a payment-received template) can occupy the entire ranked
   * list and crowd out a genuinely different result.
   */
  private async searchVectorConfig(
    access: SearchAccess,
    embeddingConfigId: string,
    values: SearchReadManyInput,
  ): Promise<{
    embeddingConfigId: string;
    contentIds: string[];
    scores: Record<string, number>;
    debugQuery?: API.Search_Request;
  }> {
    const context = {
      module: 'SearchService',
      method: 'searchVectorConfig',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(access.caller),
      embeddingConfigId,
      query: values.q,
    };

    try {
      const config =
        await this.embeddingConfigService.readOneWithCredentialsForUser(
          access.caller,
          embeddingConfigId,
        );

      const embeddings = await buildEmbeddings(
        config.provider,
        { apiKey: config.apiKey },
        { model: config.model, baseUrl: config.baseUrl },
      );
      const queryVector = await embeddings.embedQuery(values.q);

      const skip = values.skip ?? 0;
      const limit = values.limit ?? 10;

      // Over-fetch past skip+limit so there's actually a deeper pool to
      // draw from once near-duplicate-template hits get capped below -
      // capping without over-fetching would just return fewer results,
      // not more diverse ones.
      // updatedAtFrom/updatedAtTo aren't passed here - the chunk index
      // (embedding-opensearch.service.ts's provisionIndex) has no date
      // field at all, only contentId/userId/userIntegrationId/chunk
      // fields/vector. That range filter gets applied once content is
      // hydrated, back in search() - see the comment there.
      const { hits, request } =
        await this.embeddingOpenSearchService.searchVector(
          embeddingConfigId,
          queryVector,
          (await this.readOrganizationScope(access)).userIntegrationIds,
          {
            k: (skip + limit) * 4,
            inUserIntegrationIds: values.inUserIntegrationIds,
            ninUserIntegrationIds: values.ninUserIntegrationIds,
            inIds: values.inIds,
            ninIds: values.ninIds,
          },
        );

      const seenContentIds = new Set<string>();
      const templateCounts = new Map<string, number>();
      const contentIds: string[] = [];
      const scores: Record<string, number> = {};
      for (const hit of hits) {
        if (seenContentIds.has(hit.contentId)) {
          continue;
        }
        const signature = templateSignature(hit.chunkText);
        const templateCount = templateCounts.get(signature) ?? 0;
        if (templateCount >= MAX_HITS_PER_TEMPLATE) {
          continue;
        }
        seenContentIds.add(hit.contentId);
        templateCounts.set(signature, templateCount + 1);
        contentIds.push(hit.contentId);
        scores[hit.contentId] = hit.score;
        if (contentIds.length >= skip + limit) {
          break;
        }
      }

      return {
        embeddingConfigId,
        contentIds,
        scores,
        debugQuery: values.debug ? request : undefined,
      };
    } catch (error) {
      this.logger.errorWithContext(
        `Vector search failed for embedding config ${embeddingConfigId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }
}
