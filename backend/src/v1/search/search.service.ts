import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Brackets, In } from 'typeorm';
import { Client } from '@elastic/elasticsearch';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import { UserIntegrationContent } from '../user-integration-content/user-integration-content.service';
import { USER_INTEGRATION_CONTENT_INDEX } from '../user-integration-content/elasticsearch-content.service';

import { EmbeddingConfigService } from '../embedding-config/embedding-config.service';
import { EmbeddingElasticsearchService } from '../embedding-config/embedding-elasticsearch.service';
import { buildEmbeddings } from '../embedding-config/providers/build-embeddings';

import { searchLogs } from './search.log';

// Engines

export enum SearchEngine {
  POSTGRES = 'postgres',
  ELASTICSEARCH = 'elasticsearch',
  // No VECTOR value here, deliberately - embedding_config rows are
  // dynamic, user-created, with no fixed enumeration, so vector search
  // doesn't fit as a SearchEngine value the way Postgres/Elasticsearch do
  // (a small, fixed, code-defined set). It's a separate, orthogonal
  // `embeddingConfigIds` field on the request instead - see
  // plans/advanced-search-vector-embeddings.md "Search flow".
}

const ALL_SEARCH_ENGINES: SearchEngine[] = [
  SearchEngine.POSTGRES,
  SearchEngine.ELASTICSEARCH,
];

// Reciprocal rank fusion constant - standard default. Chosen as a
// pragmatic starting point for combining ranked lists whose raw scores
// aren't comparable (ts_rank, BM25, cosine similarity from different
// embedding spaces), not asserted as the ultimate right answer - see
// plans/advanced-search-vector-embeddings.md "Merge strategy must
// change, not just extend".
const RRF_K = 60;

// Empirically set from the search-tuning loop (lab/alan/search-tuning) -
// see eval-history.jsonl for full per-query results at each step:
//   weight=1 (unweighted hybrid): hit@1 64.7%, hit@3 88.2%
//   weight=2:                     hit@1 76.5%, hit@3 94.1%
//   weight=3:                     hit@1 82.4%, hit@3 94.1%  <- best
//   weight=4:                     hit@1 76.5%, hit@3 94.1%  (regressed -
//     the license/FAQ query, an exact-term match the text engine used to
//     win outright, dropped from hit@1 to hit@2)
// weight=3 brackets a genuine local maximum, not noise: it's the point
// where vector dominates ties on semantic-mismatch queries (e.g. "backend
// coding standards" vs. title "Backend Getting Started") while still
// leaving room for the text engine's own exact-term wins. The 3 remaining
// near-misses at weight=3 are structurally hard, not a tuning gap -
// near-duplicate homepage/getting-started intro text, and close
// competition between sibling pages in the same doc section. Revisit if
// the eval set grows or a different embedding model/chunking changes
// vector quality.
const TEXT_ENGINE_RRF_WEIGHT = 1;
const VECTOR_RRF_WEIGHT = 3;

// Similarity floor for vector hits, below which a chunk is dropped before
// it ever reaches RRF - calibrated against real cosine scores from the
// 417-doc corpus (ES's kNN _score for a cosine-similarity dense_vector
// field is (1 + cosine_similarity) / 2, so this is on a 0-1 scale, not raw
// cosine). Motivation: at the 18-doc scale, vector search had no
// off-topic competition, so every top hit was a confident, correct match.
// At 417 docs (399 of them general-knowledge Wikipedia articles), that
// stopped holding - e.g. querying "future plans and long term product
// direction" returns "Automotive industry" at 0.7884, edging out the
// correct "Roadmap" page (0.7701, rank 6) purely because
// VECTOR_RRF_WEIGHT=3 treats every vector hit as equally trustworthy
// regardless of how weak its own score is. Sampled queries with a genuine
// hit@1 all scored >=0.85 (e.g. "shared currency used by most European
// Union countries" -> euro, 0.9155); queries with no strong semantic
// match in the corpus clustered every candidate - right answer included
// - in the 0.74-0.79 band. 0.8 sits in the gap between those two
// clusters: it never removes a confident correct match, and it removes an
// entire weak-query candidate list (right and wrong together) rather than
// letting a mediocre score win by RRF position alone. This doesn't fix
// weak-query misses (there's no way to rank a doc RRF can't distinguish
// from its neighbors), it only stops a low-confidence vector match from
// masquerading as a confident one. See lab/alan/search-tuning/eval-history.jsonl.
const VECTOR_SIMILARITY_FLOOR = 0.8;

// Inputs

export interface SearchReadManyInput {
  q: string;
  createdAtFrom?: Date;
  createdAtTo?: Date;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  inEngines?: SearchEngine[];
  ninEngines?: SearchEngine[];
  // Orthogonal to inEngines/ninEngines - one kNN search per id, each
  // against its own embedding_chunks_{id} index (one index per config,
  // forced by dense_vector's fixed-dims-per-field constraint), fanned
  // into the same merge as the text engines. Any combination is valid:
  // omitted -> today's behavior unchanged; given with engines
  // excluded -> pure vector search; given alongside engines -> BM25 +
  // one or more vector searches merged together.
  embeddingConfigIds?: string[];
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

export interface SearchDebugInfo {
  engines: SearchEngine[];
  embeddingConfigIds: string[];
  mergeStrategy: 'single-source' | 'reciprocal-rank-fusion';
  rankedListCount: number;
  queries: {
    postgres?: { sql: string; parameters: any[] };
    elasticsearch?: Record<string, any>;
    vector?: Array<{ embeddingConfigId: string; request: Record<string, any> }>;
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
  debugQuery?: Record<string, any>;
}

// Service

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(UserIntegrationContentEntity)
    private readonly contentRepository: Repository<UserIntegrationContentEntity>,
    @Inject('ELASTICSEARCH_CLIENT')
    private readonly elasticsearchClient: Client,
    private readonly embeddingConfigService: EmbeddingConfigService,
    private readonly embeddingElasticsearchService: EmbeddingElasticsearchService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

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
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  /**
   * Resolve which engines a search should fan out to, from the request's
   * inEngines/ninEngines. Neither given -> defaults to Postgres only,
   * preserving pre-multi-engine behavior exactly.
   */
  private resolveEngines(
    inEngines?: SearchEngine[],
    ninEngines?: SearchEngine[],
  ): SearchEngine[] {
    if (inEngines && inEngines.length > 0) {
      return inEngines;
    }

    if (ninEngines && ninEngines.length > 0) {
      return ALL_SEARCH_ENGINES.filter(
        (engine) => !ninEngines.includes(engine),
      );
    }

    return [SearchEngine.POSTGRES];
  }

  private dispatchEngine(
    engine: SearchEngine,
    userId: string,
    values: SearchReadManyInput,
  ): Promise<EngineSearchResult> {
    switch (engine) {
      case SearchEngine.POSTGRES:
        return this.searchPostgres(userId, values);
      case SearchEngine.ELASTICSEARCH:
        return this.searchElasticsearch(userId, values);
      default:
        throw new Error(`Unsupported search engine: ${engine}`);
    }
  }

  /**
   * Merge results from any number of ranked lists - text engines
   * (Postgres/Elasticsearch, already full UserIntegrationContent[], in
   * relevance order) and vector searches (deduped-by-contentId id lists,
   * also in relevance order) - via reciprocal rank fusion rather than
   * comparing raw scores directly. Necessary, not optional, once vector
   * search is in the mix: ts_rank, BM25, and cosine similarity from
   * different embedding spaces aren't on a comparable scale, so sorting
   * by anything score-like across sources would be meaningless. RRF
   * combines purely by *position* within each list, which works
   * uniformly whether there are 2 lists or 100 - see
   * plans/advanced-search-vector-embeddings.md "Merge strategy must
   * change, not just extend". Adopted as a pragmatic starting point, not
   * asserted as the ultimate right answer.
   *
   * `total` is the size of the deduped union of ids across all lists -
   * an improvement over the old "sum of each list's own total" (which
   * doesn't even make sense once k-nearest vector results, which have no
   * natural "total matches" concept, are one of the lists).
   */
  private mergeRankedLists(
    rankedLists: { ids: string[]; weight: number }[],
    contentById: Map<string, UserIntegrationContent>,
    values: SearchReadManyInput,
  ): EngineSearchResult {
    const rrfScores = new Map<string, number>();

    for (const { ids, weight } of rankedLists) {
      ids.forEach((id, index) => {
        const rank = index + 1;
        rrfScores.set(id, (rrfScores.get(id) ?? 0) + weight / (RRF_K + rank));
      });
    }

    const sortedIds = Array.from(rrfScores.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    const skip = values.skip ?? 0;
    const limit = values.limit ?? 10;

    const results = sortedIds
      .slice(skip, skip + limit)
      .map((id) => contentById.get(id))
      .filter((content): content is UserIntegrationContent => Boolean(content));

    return {
      total: sortedIds.length,
      results,
    };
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
    userId: string,
    values: SearchReadManyInput,
  ): Promise<SearchReadManyOutput> {
    const context = {
      module: 'SearchService',
      method: 'search',
      ...this.contextService.getLoggingContext(),
      userId,
      query: values.q,
    };

    this.logger.logWithContext(
      searchLogs.searchStarting.replace({ query: values.q }),
      context,
    );

    try {
      // Resolve which engines to search - neither inEngines nor ninEngines
      // given -> defaults to Postgres only, preserving pre-multi-engine
      // behavior exactly. embeddingConfigIds is orthogonal to this
      // resolution entirely - it can be empty, or combined with any
      // engine resolution, in any combination.
      const engines = this.resolveEngines(values.inEngines, values.ninEngines);
      const embeddingConfigIds = values.embeddingConfigIds ?? [];

      const [engineResults, vectorResults] = await Promise.all([
        Promise.all(
          engines.map((engine) => this.dispatchEngine(engine, userId, values)),
        ),
        Promise.all(
          embeddingConfigIds.map((embeddingConfigId) =>
            this.searchVectorConfig(userId, embeddingConfigId, values),
          ),
        ),
      ]);

      // Fast path: exactly one text engine and no vector searches -
      // preserves pre-multi-source behavior exactly, same as before
      // vector search existed.
      let total: number;
      let results: UserIntegrationContent[];

      if (engineResults.length === 1 && vectorResults.length === 0) {
        total = engineResults[0].total;
        results = engineResults[0].results;
      } else {
        const contentById = new Map<string, UserIntegrationContent>();
        const rankedLists: { ids: string[]; weight: number }[] = [];

        for (const engineResult of engineResults) {
          rankedLists.push({
            ids: engineResult.results.map((result) => result.id),
            weight: TEXT_ENGINE_RRF_WEIGHT,
          });
          for (const result of engineResult.results) {
            contentById.set(result.id, result);
          }
        }

        const missingIds = new Set<string>();
        for (const vectorResult of vectorResults) {
          rankedLists.push({
            ids: vectorResult.contentIds,
            weight: VECTOR_RRF_WEIGHT,
          });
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
          const missingEntities = await this.contentRepository.find({
            where: { id: In(Array.from(missingIds)), userId },
          });
          for (const entity of missingEntities) {
            contentById.set(entity.id, this.toContent(entity));
          }
        }

        const merged = this.mergeRankedLists(rankedLists, contentById, values);
        total = merged.total;
        results = merged.results;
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
          if (engine === SearchEngine.POSTGRES) {
            queries.postgres = debugQuery as { sql: string; parameters: any[] };
          }
          if (engine === SearchEngine.ELASTICSEARCH) {
            queries.elasticsearch = debugQuery;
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
          embeddingConfigIds,
          mergeStrategy:
            engineResults.length === 1 && vectorResults.length === 0
              ? 'single-source'
              : 'reciprocal-rank-fusion',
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
   * Postgres full-text search strategy - unchanged behavior, moved out of
   * search() verbatim so it sits alongside searchElasticsearch() as an
   * isolated, independently-logged strategy.
   */
  private async searchPostgres(
    userId: string,
    values: SearchReadManyInput,
  ): Promise<EngineSearchResult> {
    const context = {
      module: 'SearchService',
      method: 'searchPostgres',
      ...this.contextService.getLoggingContext(),
      userId,
      query: values.q,
    };

    this.logger.logWithContext(
      searchLogs.postgresSearchStarting.replace({ query: values.q }),
      context,
    );

    try {
      const queryBuilder = this.contentRepository.createQueryBuilder('content');

      // Always filter by current user (security requirement)
      queryBuilder.where('content.userId = :userId', { userId });

      // Full-text search on searchableText
      queryBuilder.andWhere(
        new Brackets((qb) => {
          qb.where(
            "to_tsvector('english', content.searchable_text) @@ plainto_tsquery('english', :query)",
            { query: values.q },
          );
        }),
      );

      // Date range filtering on externalTimestamp
      if (values.createdAtFrom) {
        queryBuilder.andWhere('content.external_timestamp >= :from', {
          from: values.createdAtFrom,
        });
      }

      if (values.createdAtTo) {
        queryBuilder.andWhere('content.external_timestamp <= :to', {
          to: values.createdAtTo,
        });
      }

      // Integration filtering
      if (values.inUserIntegrationIds?.length) {
        queryBuilder.andWhere(
          'content.user_integration_id IN (:...inUserIntegrationIds)',
          {
            inUserIntegrationIds: values.inUserIntegrationIds,
          },
        );
      }

      if (values.ninUserIntegrationIds?.length) {
        queryBuilder.andWhere(
          'content.user_integration_id NOT IN (:...ninUserIntegrationIds)',
          {
            ninUserIntegrationIds: values.ninUserIntegrationIds,
          },
        );
      }

      // Get total count
      const total = await queryBuilder.getCount();

      // Order by relevance + date
      queryBuilder.orderBy(
        "ts_rank(to_tsvector('english', content.searchable_text), plainto_tsquery('english', :query))",
        'DESC',
      );
      queryBuilder.addOrderBy('content.external_timestamp', 'DESC');

      // Pagination
      if (values.skip !== undefined) {
        queryBuilder.skip(values.skip);
      }

      if (values.limit !== undefined) {
        queryBuilder.take(values.limit);
      } else {
        queryBuilder.take(10); // Default limit
      }

      // Captured after every clause is applied, so it's the exact query
      // that runs below - not a reconstruction. Only built when asked
      // for (see SearchReadManyInput.debug); getQueryAndParameters()
      // itself is cheap (it just serializes already-built query builder
      // state), but there's no reason to hold the raw SQL/params around
      // on the normal search path.
      const debugQuery = values.debug
        ? (() => {
            const [sql, parameters] = queryBuilder.getQueryAndParameters();
            return { sql, parameters };
          })()
        : undefined;

      const entities = await queryBuilder.getMany();
      const results: UserIntegrationContent[] = entities.map((entity) => ({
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
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
      }));

      this.logger.logWithContext(
        searchLogs.postgresSearchComplete.replace({ count: total }),
        context,
      );

      return {
        total,
        results,
        debugQuery,
      };
    } catch (error) {
      this.logger.errorWithContext(
        searchLogs.postgresSearchFailed.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Elasticsearch search strategy - plain multi_match against the same
   * fields Postgres's searchableText draws from, filtered by userId and
   * the same integration in/nin filters. No boosting/relevance tuning in
   * Part 1 (see plans/elasticsearch-part-1.md).
   */
  private async searchElasticsearch(
    userId: string,
    values: SearchReadManyInput,
  ): Promise<EngineSearchResult> {
    const context = {
      module: 'SearchService',
      method: 'searchElasticsearch',
      ...this.contextService.getLoggingContext(),
      userId,
      query: values.q,
    };

    this.logger.logWithContext(
      searchLogs.elasticsearchSearchStarting.replace({ query: values.q }),
      context,
    );

    try {
      // Dynamic mapping (deliberately not overridden - see
      // plans/elasticsearch-part-1.md) gives every string field a `text`
      // type plus a `.keyword` subfield. `term`/`terms` need the `.keyword`
      // subfield for exact matches - querying the analyzed `text` field
      // directly would tokenize a UUID on its hyphens and silently match
      // nothing.
      const filter: Record<string, any>[] = [
        { term: { 'userId.keyword': userId } },
      ];

      if (values.createdAtFrom || values.createdAtTo) {
        const range: Record<string, any> = {};
        if (values.createdAtFrom) {
          range.gte = values.createdAtFrom;
        }
        if (values.createdAtTo) {
          range.lte = values.createdAtTo;
        }
        filter.push({ range: { externalTimestamp: range } });
      }

      if (values.inUserIntegrationIds?.length) {
        filter.push({
          terms: { 'userIntegrationId.keyword': values.inUserIntegrationIds },
        });
      }

      const mustNot: Record<string, any>[] = [];
      if (values.ninUserIntegrationIds?.length) {
        mustNot.push({
          terms: { 'userIntegrationId.keyword': values.ninUserIntegrationIds },
        });
      }

      const skip = values.skip ?? 0;
      const limit = values.limit ?? 10;

      // Built as its own value, not inline, so it can double as the
      // `debug=true` response field (see SearchReadManyInput.debug) - the
      // exact request object sent below, not a reconstruction.
      const request = {
        index: USER_INTEGRATION_CONTENT_INDEX,
        from: skip,
        size: limit,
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
                    'content.title^5',
                    'content.summary^2',
                    'searchableText',
                    'content.body',
                  ],
                },
              },
            ],
            filter,
            must_not: mustNot,
          },
        },
        sort: [
          { _score: { order: 'desc' } },
          { externalTimestamp: { order: 'desc' } },
        ],
      };

      const response = await this.elasticsearchClient.search(request);

      const total =
        typeof response.hits.total === 'number'
          ? response.hits.total
          : (response.hits.total?.value ?? 0);

      const results: UserIntegrationContent[] = response.hits.hits.map(
        (hit) => {
          const source = hit._source as Record<string, any>;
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
            createdAt: new Date(source.createdAt),
            updatedAt: new Date(source.updatedAt),
          };
        },
      );

      this.logger.logWithContext(
        searchLogs.elasticsearchSearchComplete.replace({ count: total }),
        context,
      );

      return {
        total,
        results,
        debugQuery: values.debug ? request : undefined,
      };
    } catch (error) {
      this.logger.errorWithContext(
        searchLogs.elasticsearchSearchFailed.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Vector search strategy - one call per requested embeddingConfigId,
   * each against its own embedding_chunks_{id} Elasticsearch index (one
   * index per config, forced by dense_vector's fixed-dims-per-field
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
   * UserIntegrationContent record (hydrated later in search()).
   */
  private async searchVectorConfig(
    userId: string,
    embeddingConfigId: string,
    values: SearchReadManyInput,
  ): Promise<{
    embeddingConfigId: string;
    contentIds: string[];
    debugQuery?: Record<string, any>;
  }> {
    const context = {
      module: 'SearchService',
      method: 'searchVectorConfig',
      ...this.contextService.getLoggingContext(),
      userId,
      embeddingConfigId,
      query: values.q,
    };

    try {
      const config =
        await this.embeddingConfigService.readOneWithCredentialsForUser(
          userId,
          embeddingConfigId,
        );

      const embeddings = await buildEmbeddings(
        config.provider,
        config.credentials || {},
        config.config || {},
      );
      const queryVector = await embeddings.embedQuery(values.q);

      const skip = values.skip ?? 0;
      const limit = values.limit ?? 10;

      const { hits, request } =
        await this.embeddingElasticsearchService.searchVector(
          embeddingConfigId,
          queryVector,
          userId,
          {
            k: skip + limit,
            inUserIntegrationIds: values.inUserIntegrationIds,
          },
        );

      const seen = new Set<string>();
      const contentIds: string[] = [];
      for (const hit of hits) {
        if (hit.score < VECTOR_SIMILARITY_FLOOR) {
          continue;
        }
        if (!seen.has(hit.contentId)) {
          seen.add(hit.contentId);
          contentIds.push(hit.contentId);
        }
      }

      return {
        embeddingConfigId,
        contentIds,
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
