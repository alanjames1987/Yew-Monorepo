import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationContentEntity } from './entities/user-integration-content.entity';

import {
  UserIntegrationContentNotFoundError,
  UserIntegrationContentDuplicateError,
} from './user-integration-content.error';
import { userIntegrationContentLogs } from './user-integration-content.log';
import { OpenSearchContentService } from './opensearch-content.service';
import { EmbeddingOpenSearchService } from '../embedding-config/embedding-opensearch.service';
import { OrganizationUserService } from '../organization-user/organization-user.service';

// Domain Types

export interface UserIntegrationContent {
  id: string;
  userId: string;
  // Shared with this organization's members, from its user integration
  organizationId: string;
  userIntegrationId: string;
  integrationDomain: string;
  integrationVersion: string | null;
  content: Record<string, any>;
  contentSize: number | null;
  externalId: string | null;
  externalTimestamp: Date | null;
  searchableText: string | null;
  // Search-relevance excerpt around the matched query terms - only set by
  // SearchService, never by a plain content read. See search.service.ts.
  snippet?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Inputs

export interface UserIntegrationContentReadManyInput extends BaseReadManyInput {
  user?: any;
  inUserIds?: string[];
  ninUserIds?: string[];
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  inIntegrationDomains?: string[];
  ninIntegrationDomains?: string[];
  inExternalIds?: string[];
  ninExternalIds?: string[];
}

export interface UserIntegrationContentReadOneInput {
  user?: any;
  id: string;
}

export interface UserIntegrationContentReadLatestByExternalIdsInput {
  userIntegrationId: string;
  externalIds: string[];
}

export interface UserIntegrationContentReadKnownExternalIdsByPrefixInput {
  userIntegrationId: string;
  prefix: string;
}

export interface UserIntegrationContentCreateOneInput {
  userId: string;
  organizationId: string;
  userIntegrationId: string;
  integrationDomain: string;
  integrationVersion: string;
  content: Record<string, any>;
  externalId: string | null;
  externalTimestamp: Date | null;
  searchableText: string | null;
}

export interface UserIntegrationContentUpdateOneInput {
  id: string;
  content: Record<string, any>;
  externalTimestamp: Date | null;
  searchableText: string | null;
}

// Outputs

export interface UserIntegrationContentReadManyOutput {
  total: number;
  results: UserIntegrationContent[];
}

// sortKey is whitelisted against real column references, same reasoning
// as SEARCH_SORT_FIELDS in search.service.ts - sortKey previously went
// straight into the ORDER BY clause unvalidated.
const SORT_FIELDS = {
  integrationDomain: 'content.integrationDomain',
  integrationVersion: 'content.integrationVersion',
  contentSize: 'content.contentSize',
  externalId: 'content.externalId',
  externalTimestamp: 'content.externalTimestamp',
  createdAt: 'content.createdAt',
  updatedAt: 'content.updatedAt',
} as const;

export const USER_INTEGRATION_CONTENT_SORT_KEYS = Object.keys(
  SORT_FIELDS,
) as Array<keyof typeof SORT_FIELDS>;

type UserIntegrationContentSortKey = keyof typeof SORT_FIELDS;

// Service

@Injectable()
export class UserIntegrationContentService {
  constructor(
    @InjectRepository(UserIntegrationContentEntity)
    private readonly contentRepository: Repository<UserIntegrationContentEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly openSearchContentService: OpenSearchContentService,
    private readonly embeddingOpenSearchService: EmbeddingOpenSearchService,
    private readonly organizationUserService: OrganizationUserService,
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
      organizationId: entity.organizationId,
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
   * Read multiple content records with optional filtering and pagination
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of content domain objects
   */
  async readMany(
    values: UserIntegrationContentReadManyInput,
  ): Promise<UserIntegrationContentReadManyOutput> {
    const context = {
      module: 'UserIntegrationContentService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(
      userIntegrationContentLogs.readManyStarting,
      context,
    );

    try {
      const queryBuilder = this.contentRepository.createQueryBuilder('content');

      applyBaseReadManyFilters(queryBuilder, values);

      // Scope to the authenticated user when a user context is present (the
      // public controller route always passes one) - this intentionally
      // overrides any client-supplied inUserIds/ninUserIds, since without an
      // admin role concept yet, honoring those for an arbitrary user would
      // let any authenticated caller read any other user's synced content.
      // Internal/system callers (embedding indexer, polling content-lookup)
      // don't pass `user` and keep filtering via inUserIntegrationIds only.
      if (values.user?.id) {
        queryBuilder.andWhere('content.userId = :scopedUserId', {
          scopedUserId: values.user.id,
        });
      } else if (values.inUserIds?.length) {
        queryBuilder.andWhere('content.userId IN (:...inUserIds)', {
          inUserIds: values.inUserIds,
        });
      }

      if (values.ninUserIds?.length) {
        queryBuilder.andWhere('content.userId NOT IN (:...ninUserIds)', {
          ninUserIds: values.ninUserIds,
        });
      }

      if (values.inUserIntegrationIds?.length) {
        queryBuilder.andWhere(
          'content.userIntegrationId IN (:...inUserIntegrationIds)',
          {
            inUserIntegrationIds: values.inUserIntegrationIds,
          },
        );
      }

      if (values.ninUserIntegrationIds?.length) {
        queryBuilder.andWhere(
          'content.userIntegrationId NOT IN (:...ninUserIntegrationIds)',
          {
            ninUserIntegrationIds: values.ninUserIntegrationIds,
          },
        );
      }

      if (values.inIntegrationDomains?.length) {
        queryBuilder.andWhere(
          'content.integrationDomain IN (:...inIntegrationDomains)',
          {
            inIntegrationDomains: values.inIntegrationDomains,
          },
        );
      }

      if (values.ninIntegrationDomains?.length) {
        queryBuilder.andWhere(
          'content.integrationDomain NOT IN (:...ninIntegrationDomains)',
          {
            ninIntegrationDomains: values.ninIntegrationDomains,
          },
        );
      }

      if (values.inExternalIds?.length) {
        queryBuilder.andWhere('content.externalId IN (:...inExternalIds)', {
          inExternalIds: values.inExternalIds,
        });
      }

      if (values.ninExternalIds?.length) {
        queryBuilder.andWhere(
          'content.externalId NOT IN (:...ninExternalIds)',
          {
            ninExternalIds: values.ninExternalIds,
          },
        );
      }

      const total = await queryBuilder.getCount();

      if (values.sortKey || values.sortValue) {
        if (!values.sortKey || !values.sortValue) {
          throw new BadRequestException(
            'sortKey and sortValue must be provided together',
          );
        }
        if (
          !USER_INTEGRATION_CONTENT_SORT_KEYS.includes(
            values.sortKey as UserIntegrationContentSortKey,
          )
        ) {
          throw new BadRequestException(
            `Unsupported sort key: ${values.sortKey}`,
          );
        }
        // ToSort() (see common/dto/transforms.ts) transforms the DTO's
        // sortValue to 1/-1 before this ever arrives here - checking for
        // the literal string too matches search.service.ts's getSort(),
        // in case this is ever called with an untransformed raw value.
        const order =
          values.sortValue === 'asc' || values.sortValue === 1 ? 'ASC' : 'DESC';
        queryBuilder.orderBy(
          SORT_FIELDS[values.sortKey as UserIntegrationContentSortKey],
          order,
        );
      } else {
        // externalTimestamp (the content's own date), not createdAt (our
        // insertion time) - a backfill/historical sync processing newest
        // content first would otherwise surface its oldest content first
        // here, same failure class as the search default fixed for
        // ticket pvncMOiN. NULLS LAST keeps integrations/rows with no
        // externalTimestamp from bubbling to the top under Postgres'
        // default NULLS FIRST-on-DESC behavior.
        queryBuilder
          .orderBy('content.externalTimestamp', 'DESC', 'NULLS LAST')
          .addOrderBy('content.createdAt', 'DESC');
      }

      if (values.skip) {
        queryBuilder.skip(values.skip);
      }
      if (values.limit) {
        queryBuilder.take(values.limit);
      }

      const entities = await queryBuilder.getMany();
      const results = entities.map((entity) => this.toContent(entity));

      this.logger.logWithContext(
        userIntegrationContentLogs.readManyComplete.replace({ total }),
        context,
      );

      return {
        total,
        results,
      };
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationContentLogs.readManyUnexpectedError,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Read a single content record by ID
   * @param values - Input containing the content identifier
   * @returns The content domain object
   * @throws {UserIntegrationContentNotFoundError} When content is not found
   */
  async readOne(
    values: UserIntegrationContentReadOneInput,
  ): Promise<UserIntegrationContent> {
    const context = {
      module: 'UserIntegrationContentService',
      method: 'readOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationContentLogs.readOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      // Any member of the organization can open its content (Trello
      // yZHpHevi); permissions will narrow this later.
      const organizationId =
        await this.organizationUserService.readOrganizationIdForUser(
          values.user.id,
        );
      const entity = await this.contentRepository.findOne({
        where: { id: values.id, organizationId },
      });

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationContentLogs.readOneNotFound.replace({
            id: values.id,
          }),
          '',
          context,
        );
        throw new UserIntegrationContentNotFoundError(values.id);
      }

      this.logger.logWithContext(
        userIntegrationContentLogs.readOneComplete.replace({ id: values.id }),
        context,
      );

      return this.toContent(entity);
    } catch (error) {
      if (!(error instanceof UserIntegrationContentNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationContentLogs.readOneUnexpectedError.replace({
            id: values.id,
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  // Note: this method is used by the polling server to insert new data from integrations
  // it is not exposed via an API and should not be ever exposed via an API
  /**
   * Create a new content record
   * @param values - Input containing all required content fields
   * @returns The created content domain object
   */
  async createOne(
    values: UserIntegrationContentCreateOneInput,
  ): Promise<UserIntegrationContent> {
    const context = {
      module: 'UserIntegrationContentService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: values.userIntegrationId,
      userId: values.userId,
      integrationDomain: values.integrationDomain,
    };

    this.logger.logWithContext(
      userIntegrationContentLogs.createOneStarting.replace({
        integrationId: values.userIntegrationId,
        userId: values.userId,
        domain: values.integrationDomain,
      }),
      context,
    );

    try {
      // Calculate content size in bytes
      const contentSize = Buffer.byteLength(
        JSON.stringify(values.content),
        'utf8',
      );

      const entity = this.contentRepository.create({
        userId: values.userId,
        organizationId: values.organizationId,
        userIntegrationId: values.userIntegrationId,
        integrationDomain: values.integrationDomain,
        integrationVersion: values.integrationVersion,
        content: values.content,
        contentSize,
        externalId: values.externalId,
        externalTimestamp: values.externalTimestamp,
        searchableText: values.searchableText,
      });

      const savedEntity = await this.contentRepository.save(entity);

      this.logger.logWithContext(
        userIntegrationContentLogs.createOneComplete.replace({
          id: savedEntity.id,
        }),
        context,
      );

      return this.toContent(savedEntity);
    } catch (error: any) {
      // Postgres unique_violation on the (userIntegrationId, externalId)
      // index - almost always a concurrently-processed task winning a race
      // against this one, not a real failure. See
      // IDX_user_integration_content_user_integration_id_external_id.
      const pgCode = error?.code || error?.driverError?.code;
      if (pgCode === '23505') {
        this.logger.warnWithContext(
          userIntegrationContentLogs.createOneDuplicateSkipped.replace({
            integrationId: values.userIntegrationId,
            externalId: values.externalId || '',
          }),
          context,
        );
        throw new UserIntegrationContentDuplicateError(
          values.userIntegrationId,
          values.externalId || '',
        );
      }

      this.logger.errorWithContext(
        userIntegrationContentLogs.createOneUnexpectedError.replace({
          integrationId: values.userIntegrationId,
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  // Note: like createOne, this is used by the polling server (via
  // ContentReconciliationService) to update existing rows in place when an
  // integration reports a changed version of something already saved - not
  // exposed via an API.
  /**
   * Update a content row in place (same id) - the externalId never changes,
   * so this never interacts with the unique index on (userIntegrationId,
   * externalId). Recomputes contentSize the same way createOne does.
   */
  async updateOne(
    values: UserIntegrationContentUpdateOneInput,
  ): Promise<UserIntegrationContent> {
    const context = {
      module: 'UserIntegrationContentService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationContentLogs.updateOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      const contentSize = Buffer.byteLength(
        JSON.stringify(values.content),
        'utf8',
      );

      await this.contentRepository.update(values.id, {
        content: values.content,
        contentSize,
        externalTimestamp: values.externalTimestamp,
        searchableText: values.searchableText,
      });

      const entity = await this.contentRepository.findOneBy({
        id: values.id,
      });
      if (!entity) {
        throw new UserIntegrationContentNotFoundError(values.id);
      }

      this.logger.logWithContext(
        userIntegrationContentLogs.updateOneComplete.replace({
          id: values.id,
        }),
        context,
      );

      return this.toContent(entity);
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationContentLogs.updateOneUnexpectedError.replace({
          id: values.id,
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Soft delete a single content row by id - used when an integration
   * reports a specific item as deleted (e.g. a cancelled calendar event, a
   * trashed email), as opposed to softDeleteByUserIntegrationId's bulk
   * wipe of an entire integration's content.
   */
  async softDeleteOne(id: string): Promise<void> {
    const context = {
      module: 'UserIntegrationContentService',
      method: 'softDeleteOne',
      ...this.contextService.getLoggingContext(),
      id,
    };

    this.logger.logWithContext(
      userIntegrationContentLogs.softDeleteOneStarting.replace({ id }),
      context,
    );

    try {
      await this.contentRepository.softDelete({ id });

      this.logger.logWithContext(
        userIntegrationContentLogs.softDeleteOneComplete.replace({ id }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationContentLogs.softDeleteOneUnexpectedError.replace({
          id,
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Soft delete every content row belonging to a user integration - called
   * when that user integration itself is soft deleted, so a deleted
   * integration doesn't leave its content behind still readable/searchable.
   * The Postgres side is a single bulk UPDATE, not one delete per row, but
   * the OpenSearch/embedding cascade that follows it has to happen one
   * content id at a time (or, for embeddings, one batched call) the same
   * way the single-row delete path already does via
   * ContentReconciliationService.handleDelete - there's no bulk
   * equivalent of that cascade to reuse, only the single-row primitives
   * (OpenSearchContentService.deleteOne, EmbeddingOpenSearchService's
   * delete methods). A failure in either is logged and swallowed, not
   * thrown - the Postgres soft-delete already succeeded and must not be
   * undone by a search-index problem, same principle used everywhere else
   * this cascade happens.
   */
  async softDeleteByUserIntegrationId(
    userIntegrationId: string,
  ): Promise<void> {
    const context = {
      module: 'UserIntegrationContentService',
      method: 'softDeleteByUserIntegrationId',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };

    this.logger.logWithContext(
      userIntegrationContentLogs.softDeleteByUserIntegrationIdStarting.replace({
        integrationId: userIntegrationId,
      }),
      context,
    );

    try {
      // Fetched before the soft-delete below - once deleted_at is set,
      // this repository's default queries exclude the rows, so this is
      // the last point they're visible without passing withDeleted: true.
      const affected = await this.contentRepository.find({
        where: { userIntegrationId },
        select: {
          id: true,
        },
      });
      const contentIds = affected.map((row) => row.id);

      const result = await this.contentRepository.softDelete({
        userIntegrationId,
      });

      for (const contentId of contentIds) {
        try {
          await this.openSearchContentService.deleteOne(contentId);
        } catch (openSearchError) {
          this.logger.warnWithContext(
            `Failed to delete content ${contentId} from OpenSearch during bulk soft-delete of user-integration ${userIntegrationId} (Postgres soft-delete already succeeded): ${
              openSearchError instanceof Error
                ? openSearchError.message
                : String(openSearchError)
            }`,
            context,
          );
        }
      }

      if (contentIds.length > 0) {
        try {
          await this.embeddingOpenSearchService.deleteChunksByContentIds(
            contentIds,
          );
        } catch (embeddingError) {
          this.logger.warnWithContext(
            `Failed to delete embedding chunks for ${contentIds.length} content id(s) during bulk soft-delete of user-integration ${userIntegrationId}: ${
              embeddingError instanceof Error
                ? embeddingError.message
                : String(embeddingError)
            }`,
            context,
          );
        }
      }

      this.logger.logWithContext(
        userIntegrationContentLogs.softDeleteByUserIntegrationIdComplete.replace(
          { integrationId: userIntegrationId, count: result.affected || 0 },
        ),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationContentLogs.softDeleteByUserIntegrationIdUnexpectedError.replace(
          {
            integrationId: userIntegrationId,
            error: error instanceof Error ? error.message : String(error),
          },
        ),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  async readLatestByExternalIds(
    values: UserIntegrationContentReadLatestByExternalIdsInput,
  ): Promise<Map<string, UserIntegrationContent>> {
    if (!values.externalIds || values.externalIds.length === 0) {
      return new Map<string, UserIntegrationContent>();
    }

    const queryBuilder = this.contentRepository.createQueryBuilder('content');
    queryBuilder
      .distinctOn(['content.externalId'])
      .where('content.userIntegrationId = :userIntegrationId', {
        userIntegrationId: values.userIntegrationId,
      })
      .andWhere('content.externalId IN (:...externalIds)', {
        externalIds: values.externalIds,
      })
      .orderBy('content.externalId', 'ASC')
      .addOrderBy('content.createdAt', 'DESC');

    const entities = await queryBuilder.getMany();
    const map = new Map<string, UserIntegrationContent>();
    for (const entity of entities) {
      if (!entity.externalId) {
        continue;
      }
      map.set(entity.externalId, this.toContent(entity));
    }

    return map;
  }

  /**
   * All currently-known (non-deleted) externalIds for this userIntegration
   * that start with `prefix` - lets an integration that can list a whole
   * namespace (an FTP directory, a crawled URL tree) diff "what we already
   * have under here" against "what's actually still there" to detect a
   * removal, since nothing diffs that automatically on the write side (see
   * ContentReconciliationService - delete is only ever explicit).
   */
  async readKnownExternalIdsByPrefix(
    values: UserIntegrationContentReadKnownExternalIdsByPrefixInput,
  ): Promise<Set<string>> {
    if (!values.prefix) {
      return new Set<string>();
    }

    // Escape LIKE's own wildcard characters in case a real path ever
    // contains a literal '%' or '_' - without this, such a path would
    // match far more than intended instead of failing closed.
    const escapedPrefix = values.prefix.replace(/[\\%_]/g, '\\$&');

    const entities = await this.contentRepository
      .createQueryBuilder('content')
      .select(['content.externalId'])
      .where('content.userIntegrationId = :userIntegrationId', {
        userIntegrationId: values.userIntegrationId,
      })
      .andWhere("content.externalId LIKE :prefix || '%' ESCAPE '\\'", {
        prefix: escapedPrefix,
      })
      .getMany();

    const ids = new Set<string>();
    for (const entity of entities) {
      if (entity.externalId) {
        ids.add(entity.externalId);
      }
    }
    return ids;
  }
}
