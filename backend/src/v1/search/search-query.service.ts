import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { SearchQueryEntity } from './entities/search-query.entity';

// Inputs

export interface CreateSearchQueryInput {
  userId: string;
  query: Record<string, any>;
}

export interface ReadManySearchQueryInput {
  userId: string;
  skip?: number;
  limit?: number;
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
    const [results, total] = await this.searchQueryRepository.findAndCount({
      where: { userId: values.userId },
      order: { createdAt: 'DESC' },
      skip: values.skip ?? 0,
      take: values.limit ?? 10,
    });

    return { total, results };
  }
}
