import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Brackets } from 'typeorm';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import { UserIntegrationContent } from '../user-integration-content/user-integration-content.service';

import { searchLogs } from './search.log';

// Inputs

export interface SearchReadManyInput {
  q: string;
  createdAtFrom?: Date;
  createdAtTo?: Date;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  skip?: number;
  limit?: number;
}

// Outputs

export interface SearchReadManyOutput {
  total: number;
  results: UserIntegrationContent[];
}

// Service

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(UserIntegrationContentEntity)
    private readonly contentRepository: Repository<UserIntegrationContentEntity>,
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
   * Search content records with full-text search and optional filtering
   * @param userId - Current user ID (for security filtering)
   * @param values - Input parameters including search query, filters, and pagination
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
      const results = entities.map((entity) => this.toContent(entity));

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
}
