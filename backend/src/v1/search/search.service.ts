import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Brackets } from 'typeorm';
import { Client } from '@elastic/elasticsearch';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import { UserIntegrationContent } from '../user-integration-content/user-integration-content.service';
import { USER_INTEGRATION_CONTENT_INDEX } from '../user-integration-content/elasticsearch-content.service';

import { searchLogs } from './search.log';

// Engines

export enum SearchEngine {
  POSTGRES = 'postgres',
  ELASTICSEARCH = 'elasticsearch',
  // VECTOR = 'vector' - reserved for the later vector-search part; not a
  // valid value yet, listed here only so the shape doesn't change when
  // that part lands - just adds a value + a searchVector() strategy.
}

const ALL_SEARCH_ENGINES: SearchEngine[] = [
  SearchEngine.POSTGRES,
  SearchEngine.ELASTICSEARCH,
];

// Inputs

export interface SearchReadManyInput {
  q: string;
  createdAtFrom?: Date;
  createdAtTo?: Date;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  inEngines?: SearchEngine[];
  ninEngines?: SearchEngine[];
  skip?: number;
  limit?: number;
}

// Outputs

export interface SearchReadManyOutput {
  total: number;
  results: UserIntegrationContent[];
}

interface EngineSearchResult {
  total: number;
  results: UserIntegrationContent[];
}

// Service

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(UserIntegrationContentEntity)
    private readonly contentRepository: Repository<UserIntegrationContentEntity>,
    @Inject('ELASTICSEARCH_CLIENT')
    private readonly elasticsearchClient: Client,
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
   * Merge more than one engine's results together. Only matters when the
   * caller actually requested multiple engines - the common case (one
   * engine resolved) skips all of this and returns that engine's result
   * untouched.
   *
   * Dedupes by id (favoring the earliest engine in resolution order),
   * since the same Postgres row id is also used as the Elasticsearch
   * document id (see ElasticsearchContentService.indexOne). Sorts by
   * externalTimestamp desc rather than relevance score, since Postgres's
   * ts_rank and Elasticsearch's BM25 _score aren't on a comparable scale.
   * `total` is the sum of each engine's own total - an approximation, not
   * a deduped count (see plans/elasticsearch-part-1.md Open Questions).
   */
  private mergeEngineResults(
    engineResults: EngineSearchResult[],
    values: SearchReadManyInput,
  ): EngineSearchResult {
    if (engineResults.length === 1) {
      return engineResults[0];
    }

    const seen = new Map<string, UserIntegrationContent>();
    let total = 0;

    for (const engineResult of engineResults) {
      total += engineResult.total;
      for (const result of engineResult.results) {
        if (!seen.has(result.id)) {
          seen.set(result.id, result);
        }
      }
    }

    const merged = Array.from(seen.values()).sort((a, b) => {
      const aTime = a.externalTimestamp
        ? new Date(a.externalTimestamp).getTime()
        : 0;
      const bTime = b.externalTimestamp
        ? new Date(b.externalTimestamp).getTime()
        : 0;
      return bTime - aTime;
    });

    const skip = values.skip ?? 0;
    const limit = values.limit ?? 10;

    return {
      total,
      results: merged.slice(skip, skip + limit),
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
      // behavior exactly.
      let engines: SearchEngine[];
      if (values.inEngines && values.inEngines.length > 0) {
        engines = values.inEngines;
      } else if (values.ninEngines && values.ninEngines.length > 0) {
        engines = ALL_SEARCH_ENGINES.filter(
          (engine) => !values.ninEngines!.includes(engine),
        );
      } else {
        engines = [SearchEngine.POSTGRES];
      }

      const engineResults = await Promise.all(
        engines.map((engine) => {
          switch (engine) {
            case SearchEngine.POSTGRES:
              return this.searchPostgres(userId, values);
            case SearchEngine.ELASTICSEARCH:
              return this.searchElasticsearch(userId, values);
            default:
              throw new Error(`Unsupported search engine: ${engine}`);
          }
        }),
      );

      // Merge more than one engine's results together - only matters when
      // the caller actually requested multiple engines; the common case
      // (a single engine resolved) just uses that engine's result as-is.
      // Dedupes by id (favoring the earliest engine in resolution order),
      // since the same Postgres row id is also used as the Elasticsearch
      // document id (see ElasticsearchContentService.indexOne). Sorts by
      // externalTimestamp desc rather than relevance score, since
      // Postgres's ts_rank and Elasticsearch's BM25 _score aren't on a
      // comparable scale. `total` is the sum of each engine's own total -
      // an approximation, not a deduped count (see
      // plans/elasticsearch-part-1.md Open Questions).
      let total: number;
      let results: UserIntegrationContent[];

      if (engineResults.length === 1) {
        total = engineResults[0].total;
        results = engineResults[0].results;
      } else {
        const seen = new Map<string, UserIntegrationContent>();
        total = 0;

        for (const engineResult of engineResults) {
          total += engineResult.total;
          for (const result of engineResult.results) {
            if (!seen.has(result.id)) {
              seen.set(result.id, result);
            }
          }
        }

        const merged = Array.from(seen.values()).sort((a, b) => {
          const aTime = a.externalTimestamp
            ? new Date(a.externalTimestamp).getTime()
            : 0;
          const bTime = b.externalTimestamp
            ? new Date(b.externalTimestamp).getTime()
            : 0;
          return bTime - aTime;
        });

        const skip = values.skip ?? 0;
        const limit = values.limit ?? 10;

        results = merged.slice(skip, skip + limit);
      }

      this.logger.logWithContext(
        searchLogs.searchComplete.replace({ count: total }),
        context,
      );

      return {
        total,
        results,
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

      const response = await this.elasticsearchClient.search({
        index: USER_INTEGRATION_CONTENT_INDEX,
        from: skip,
        size: limit,
        query: {
          bool: {
            must: [
              {
                multi_match: {
                  query: values.q,
                  fields: [
                    'searchableText',
                    'content.title',
                    'content.summary',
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
      });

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
}
