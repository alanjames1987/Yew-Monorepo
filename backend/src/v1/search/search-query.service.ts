import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { SearchQueryEntity } from './entities/search-query.entity';

// Inputs

export interface CreateSearchQueryInput {
  userId: string;
  query: Record<string, any>;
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
}
