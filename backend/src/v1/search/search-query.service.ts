import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  SearchQueryEntity,
  SearchQuerySource,
} from './entities/search-query.entity';

// Inputs

export interface CreateSearchQueryInput {
  userId: string;
  query: Record<string, any>;
  source: SearchQuerySource;
  // The first (up to) 10 results this search returned, in rank order. Optional
  // - callers that record a query without having run a search omit it.
  topResults?: Record<string, any>[];
}

export interface ReadManySearchQueryInput {
  userId: string;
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
    const searchQuery = this.searchQueryRepository.create({
      userId: values.userId,
      query: values.query,
      source: values.source,
      topResults: values.topResults ?? null,
    });

    return await this.searchQueryRepository.save(searchQuery);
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
    const queryBuilder = this.searchQueryRepository
      .createQueryBuilder('searchQuery')
      .where('searchQuery.userId = :userId', { userId: values.userId });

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
