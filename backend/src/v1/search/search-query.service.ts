import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import {
  SearchQueryEntity,
  SearchQuerySource,
  SearchQueryTopResult,
  StoredSearchQuery,
} from './entities/search-query.entity';
import {
  Caller,
  actingUserId,
  organizationFor,
} from '../../common/permission/caller';
import {
  SecureRefusedError,
  assertWrite,
  secure,
} from '../../common/permission/secure';
import {
  CONFIG_KINDS,
  canPickConfigs,
  settingConfigIds,
} from '../../common/permission/setting-configs';
import { searchQueryRecipe } from './search-query.permission';

// Inputs

export interface CreateSearchQueryInput {
  caller: Caller;
  query: StoredSearchQuery;
  source: SearchQuerySource;
  // The first (up to) 10 results this search returned, in rank order. Optional
  // - callers that record a query without having run a search omit it.
  topResults?: SearchQueryTopResult[];
  // The search that caused this one (qpjOXRxe). Omitted/null for user
  // searches.
  parentSearchQueryId?: string | null;
  // Where the search came from (req.ip). See SearchQueryEntity.ipAddress.
  ipAddress?: string | null;
}

export interface ReadManySearchQueryInput {
  // Only this person's
  userId?: string;
  caller: Caller;
  skip?: number;
  limit?: number;
  // Standard in*/nin* array filters on origin - include only / exclude these
  // sources (api/mcp). Omitted = no constraint on source.
  inSources?: SearchQuerySource[];
  ninSources?: SearchQuerySource[];
}

// Service

@Injectable()
export class SearchQueryService {
  constructor(
    @InjectRepository(SearchQueryEntity)
    private readonly searchQueryRepository: Repository<SearchQueryEntity>,
  ) {}

  /**
   * Record a search query for analytics and history
   * @param values - Input parameters including userId and query object
   * @returns The created search query record
   */
  async createOne(values: CreateSearchQueryInput): Promise<SearchQueryEntity> {
    // Only for yourself: the new row's userId is the caller, in the
    // organization the request runs in (Trello ejNdM3Ei)
    const userId = actingUserId(values.caller);
    const organizationId = organizationFor(values.caller);
    await assertWrite(
      this.searchQueryRepository.manager,
      searchQueryRecipe,
      'createOne',
      values.caller,
      { userId, organizationId },
    );

    // A follow-up search continues one in the same organization
    if (values.parentSearchQueryId) {
      const parent = await this.searchQueryRepository.count({
        where: { id: values.parentSearchQueryId, organizationId },
      });
      if (!parent) {
        throw new SecureRefusedError('parentSearchQueryId was not found');
      }
    }

    const searchQuery = this.searchQueryRepository.create({
      userId,
      organizationId,
      query: await this.withSettings(values.caller, values.query),
      source: values.source,
      topResults: values.topResults ?? null,
      parentSearchQueryId: values.parentSearchQueryId ?? null,
      ipAddress: values.ipAddress ?? null,
    });

    return await this.searchQueryRepository.save(searchQuery);
  }

  /**
   * Fills in the configs from the caller's settings (Trello 8rgMr2wW) for
   * each kind of config they can't list, so can't have picked: someone
   * without ragConfig.read still gets summaries from the rag config an
   * admin put in their settings. Someone who can list them picked
   * deliberately, "none" included, so their choice stands.
   */
  private async withSettings(
    caller: Caller,
    query: StoredSearchQuery,
  ): Promise<StoredSearchQuery> {
    const missing = CONFIG_KINDS.filter(
      (kind) => !query[`${kind}ConfigId`] && !canPickConfigs(caller, kind),
    );
    if (missing.length === 0 || caller.kind !== 'user') {
      return query;
    }
    const defaults = await settingConfigIds(
      this.searchQueryRepository.manager,
      caller.userId,
      organizationFor(caller),
    );
    const filled = { ...query };
    for (const kind of missing) {
      if (defaults[kind]) {
        filled[`${kind}ConfigId`] = defaults[kind];
      }
    }
    return filled;
  }

  /**
   * Save the first page's results on a search, once (qpjOXRxe). Only writes
   * when topResults is still empty, so re-requesting page 1 (refresh, back
   * button) never overwrites the snapshot taken when the search first ran.
   */
  async setTopResultsIfEmpty(
    caller: Caller,
    id: string,
    topResults: SearchQueryTopResult[],
  ): Promise<void> {
    // Only your own search can be written to
    const own = await secure(
      this.searchQueryRepository
        .createQueryBuilder('searchQuery')
        .where('searchQuery.id = :id', { id }),
      searchQueryRecipe,
      'setTopResultsIfEmpty',
      caller,
    ).getOne();
    if (!own) {
      return;
    }
    await this.searchQueryRepository.update(
      { id, topResults: IsNull() },
      { topResults },
    );
  }

  /**
   * Read one of the caller's recorded search queries, or null when it doesn't
   * exist or belongs to someone else (callers treat both as not found, so the
   * endpoint never reveals another user's query ids).
   */
  async readOne(values: {
    caller: Caller;
    id: string;
  }): Promise<SearchQueryEntity | null> {
    return await secure(
      this.searchQueryRepository
        .createQueryBuilder('searchQuery')
        .where('searchQuery.id = :id', { id: values.id }),
      searchQueryRecipe,
      'readOne',
      values.caller,
    ).getOne();
  }

  /**
   * List a user's recorded search queries, newest first. Read-only history
   * for the "previous queries" page - scoped to the caller's own queries.
   */
  async readMany(
    values: ReadManySearchQueryInput,
  ): Promise<{ total: number; results: SearchQueryEntity[] }> {
    // Query builder (not findAndCount's object `where`) so inSources and
    // ninSources can both constrain the same `source` column at once.
    const queryBuilder =
      this.searchQueryRepository.createQueryBuilder('searchQuery');
    // Only searches this caller's grants reach
    secure(queryBuilder, searchQueryRecipe, 'readMany', values.caller);
    // Only this person's, when asked
    if (values.userId) {
      queryBuilder.andWhere('searchQuery.userId = :onlyUserId', {
        onlyUserId: values.userId,
      });
    }

    if (values.inSources && values.inSources.length > 0) {
      queryBuilder.andWhere('searchQuery.source IN (:...inSources)', {
        inSources: values.inSources,
      });
    }

    if (values.ninSources && values.ninSources.length > 0) {
      queryBuilder.andWhere('searchQuery.source NOT IN (:...ninSources)', {
        ninSources: values.ninSources,
      });
    }

    const [results, total] = await queryBuilder
      .orderBy('searchQuery.createdAt', 'DESC')
      .skip(values.skip ?? 0)
      .take(values.limit ?? 10)
      .getManyAndCount();

    return { total, results };
  }
}

/**
 * Rebuild the search pipeline's input from a saved search's `query` jsonb
 * (qpjOXRxe). jsonb stores dates as ISO strings, so they're turned back into
 * Dates here; everything else is stored already in the pipeline's shape.
 */
export function searchInputFromQuery(
  query: StoredSearchQuery,
): SearchQueryStoredInput {
  const toDate = (value: Date | string | undefined): Date | undefined =>
    value === undefined || value === null ? undefined : new Date(value);
  return {
    q: query.q,
    inIds: query.inIds,
    ninIds: query.ninIds,
    sortKey: query.sortKey,
    sortValue: query.sortValue,
    createdAtFrom: toDate(query.createdAtFrom),
    createdAtTo: toDate(query.createdAtTo),
    updatedAtFrom: toDate(query.updatedAtFrom),
    updatedAtTo: toDate(query.updatedAtTo),
    inUserIntegrationIds: query.inUserIntegrationIds,
    ninUserIntegrationIds: query.ninUserIntegrationIds,
    embeddingConfigId: query.embeddingConfigId,
    rerankConfigId: query.rerankConfigId,
    ragConfigId: query.ragConfigId,
    agentConfigId: query.agentConfigId,
    citationConfigId: query.citationConfigId,
  };
}

// Everything that defines a saved search, in the search pipeline's types.
export interface SearchQueryStoredInput {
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
  embeddingConfigId?: string;
  rerankConfigId?: string;
  ragConfigId?: string;
  agentConfigId?: string;
  citationConfigId?: string;
}
