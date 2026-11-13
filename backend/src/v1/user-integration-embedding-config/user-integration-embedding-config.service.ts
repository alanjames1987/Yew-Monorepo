import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { UserIntegrationService } from '../user-integration/user-integration.service';
import { EmbeddingConfigService } from '../embedding-config/embedding-config.service';

import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';

import {
  UserIntegrationEmbeddingConfigNotFoundError,
  UserIntegrationEmbeddingConfigAlreadyExistsError,
} from './user-integration-embedding-config.error';

import { userIntegrationEmbeddingConfigLogs } from './user-integration-embedding-config.log';

// Domain types

export interface UserIntegrationEmbeddingConfig {
  id: string;
  userId: string;
  userIntegrationId: string;
  embeddingConfigId: string;
  chunkSize: number | null;
  chunkOverlap: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserIntegrationEmbeddingConfigCreateOneInput {
  userId: string;
  userIntegrationId: string;
  embeddingConfigId: string;
  chunkSize?: number | null;
  chunkOverlap?: number | null;
}

export interface UserIntegrationEmbeddingConfigReadManyInput
  extends BaseReadManyInput {
  userId: string;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  inEmbeddingConfigIds?: string[];
  ninEmbeddingConfigIds?: string[];
}

export interface UserIntegrationEmbeddingConfigUpdateOneInput {
  userId: string;
  id: string;
  chunkSize?: number | null;
  chunkOverlap?: number | null;
}

export interface UserIntegrationEmbeddingConfigDeleteOneInput {
  userId: string;
  id: string;
}

// Internal-only shape for the indexer - the attachment's own chunk
// overrides plus the full embedding_config (with credentials) it points
// at, loaded via this entity's own relation rather than by calling
// EmbeddingConfigService, so this module doesn't need a dependency back
// on EmbeddingConfigService for this particular read.
export interface AttachedEmbeddingConfig {
  attachmentId: string;
  chunkSize: number | null;
  chunkOverlap: number | null;
  embeddingConfig: {
    id: string;
    provider: string;
    model: string;
    baseUrl: string | null;
    chunkSize: number | null;
    chunkOverlap: number | null;
    apiKey: string | null;
  };
}

// Service

@Injectable()
export class UserIntegrationEmbeddingConfigService {
  constructor(
    @InjectRepository(UserIntegrationEmbeddingConfigEntity)
    private readonly repository: Repository<UserIntegrationEmbeddingConfigEntity>,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly embeddingConfigService: EmbeddingConfigService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toDomain(
    entity: UserIntegrationEmbeddingConfigEntity,
  ): UserIntegrationEmbeddingConfig {
    return {
      id: entity.id,
      userId: entity.userId,
      userIntegrationId: entity.userIntegrationId,
      embeddingConfigId: entity.embeddingConfigId,
      chunkSize: entity.chunkSize,
      chunkOverlap: entity.chunkOverlap,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  async createOne(
    values: UserIntegrationEmbeddingConfigCreateOneInput,
  ): Promise<UserIntegrationEmbeddingConfig> {
    const context = {
      module: 'UserIntegrationEmbeddingConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: values.userIntegrationId,
      embeddingConfigId: values.embeddingConfigId,
    };

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.createOneStarting.replace({
        userIntegrationId: values.userIntegrationId,
        embeddingConfigId: values.embeddingConfigId,
      }),
      context,
    );

    // Ownership check on both sides - throws UserIntegrationNotFoundError
    // / EmbeddingConfigNotFoundError if either doesn't belong to this
    // user. Also doubles as the parent lookup that denormalized fields
    // get copied from below - every parent id a child needs comes from
    // its immediate parent's own row, not from request input, so each
    // level only ever has to look one step up (see
    // plans/advanced-search-vector-embeddings.md).
    const userIntegration = await this.userIntegrationService.readOne({
      user: { id: values.userId },
      id: values.userIntegrationId,
    });
    await this.embeddingConfigService.readOne(
      values.userId,
      values.embeddingConfigId,
    );

    const entity = this.repository.create({
      userId: userIntegration.userId,
      userIntegrationId: values.userIntegrationId,
      embeddingConfigId: values.embeddingConfigId,
      chunkSize: values.chunkSize ?? null,
      chunkOverlap: values.chunkOverlap ?? null,
    });

    try {
      const saved = await this.repository.save(entity);

      this.logger.logWithContext(
        userIntegrationEmbeddingConfigLogs.createOneComplete.replace({
          id: saved.id,
          userIntegrationId: values.userIntegrationId,
          embeddingConfigId: values.embeddingConfigId,
        }),
        context,
      );

      return this.toDomain(saved);
    } catch (error: any) {
      // Postgres unique_violation on (userIntegrationId, embeddingConfigId)
      // WHERE deleted_at IS NULL - same precise check used elsewhere in
      // this codebase, rather than treating any error as "already exists".
      const pgCode = error?.code || error?.driverError?.code;
      if (pgCode === '23505') {
        this.logger.errorWithContext(
          userIntegrationEmbeddingConfigLogs.createOneAlreadyExistsError.replace(
            {
              userIntegrationId: values.userIntegrationId,
              embeddingConfigId: values.embeddingConfigId,
            },
          ),
          '',
          context,
        );
        throw new UserIntegrationEmbeddingConfigAlreadyExistsError(
          values.userIntegrationId,
          values.embeddingConfigId,
        );
      }
      throw error;
    }
  }

  async readMany(
    values: UserIntegrationEmbeddingConfigReadManyInput,
  ): Promise<{ total: number; results: UserIntegrationEmbeddingConfig[] }> {
    const context = {
      module: 'UserIntegrationEmbeddingConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.readManyStarting,
      context,
    );

    const qb = this.repository.createQueryBuilder(
      'user_integration_embedding_config',
    );
    qb.where('user_integration_embedding_config.user_id = :userId', {
      userId: values.userId,
    });
    applyBaseReadManyFilters(qb, values);

    if (values.inUserIntegrationIds?.length) {
      qb.andWhere(
        'user_integration_embedding_config.user_integration_id IN (:...inUserIntegrationIds)',
        { inUserIntegrationIds: values.inUserIntegrationIds },
      );
    }

    if (values.ninUserIntegrationIds?.length) {
      qb.andWhere(
        'user_integration_embedding_config.user_integration_id NOT IN (:...ninUserIntegrationIds)',
        { ninUserIntegrationIds: values.ninUserIntegrationIds },
      );
    }

    if (values.inEmbeddingConfigIds?.length) {
      qb.andWhere(
        'user_integration_embedding_config.embedding_config_id IN (:...inEmbeddingConfigIds)',
        { inEmbeddingConfigIds: values.inEmbeddingConfigIds },
      );
    }

    if (values.ninEmbeddingConfigIds?.length) {
      qb.andWhere(
        'user_integration_embedding_config.embedding_config_id NOT IN (:...ninEmbeddingConfigIds)',
        { ninEmbeddingConfigIds: values.ninEmbeddingConfigIds },
      );
    }

    qb.orderBy('user_integration_embedding_config.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toDomain(entity)),
    };
  }

  async readOne(
    userId: string,
    id: string,
  ): Promise<UserIntegrationEmbeddingConfig> {
    const entity = await this.repository.findOne({ where: { id, userId } });

    if (!entity) {
      this.logger.errorWithContext(
        userIntegrationEmbeddingConfigLogs.readOneNotFoundError.replace({
          id,
        }),
        '',
        {
          module: 'UserIntegrationEmbeddingConfigService',
          method: 'readOne',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new UserIntegrationEmbeddingConfigNotFoundError(id);
    }

    return this.toDomain(entity);
  }

  async updateOne(
    values: UserIntegrationEmbeddingConfigUpdateOneInput,
  ): Promise<UserIntegrationEmbeddingConfig> {
    const context = {
      module: 'UserIntegrationEmbeddingConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.updateOneStarting.replace({
        id: values.id,
      }),
      context,
    );

    const entity = await this.repository.findOne({
      where: { id: values.id, userId: values.userId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        userIntegrationEmbeddingConfigLogs.updateOneNotFoundError.replace({
          id: values.id,
        }),
        '',
        context,
      );
      throw new UserIntegrationEmbeddingConfigNotFoundError(values.id);
    }

    if (values.chunkSize !== undefined) {
      entity.chunkSize = values.chunkSize;
    }
    if (values.chunkOverlap !== undefined) {
      entity.chunkOverlap = values.chunkOverlap;
    }

    const saved = await this.repository.save(entity);

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.updateOneComplete.replace({
        id: values.id,
      }),
      context,
    );

    return this.toDomain(saved);
  }

  async deleteOne(
    values: UserIntegrationEmbeddingConfigDeleteOneInput,
  ): Promise<void> {
    const context = {
      module: 'UserIntegrationEmbeddingConfigService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.deleteOneStarting.replace({
        id: values.id,
      }),
      context,
    );

    const entity = await this.repository.findOne({
      where: { id: values.id, userId: values.userId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        userIntegrationEmbeddingConfigLogs.deleteOneNotFoundError.replace({
          id: values.id,
        }),
        '',
        context,
      );
      throw new UserIntegrationEmbeddingConfigNotFoundError(values.id);
    }

    await this.repository.softRemove(entity);

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.deleteOneComplete.replace({
        id: values.id,
      }),
      context,
    );
  }

  /**
   * Internal-only, for EmbeddingIndexerService: every currently-attached
   * config for an integration, with the attachment's own chunk overrides
   * and the full embedding_config (including credentials) needed to
   * build a LangChain adapter. Loaded via this entity's own `embeddingConfig`
   * relation rather than by calling EmbeddingConfigService, so this
   * doesn't need a dependency back on that service for this read - not
   * user-scoped, always called with an already-validated userIntegrationId.
   */
  async readManyAttached(
    userIntegrationId: string,
  ): Promise<AttachedEmbeddingConfig[]> {
    const entities = await this.repository.find({
      where: { userIntegrationId },
      relations: ['embeddingConfig'],
    });

    return entities.map((entity) => ({
      attachmentId: entity.id,
      chunkSize: entity.chunkSize,
      chunkOverlap: entity.chunkOverlap,
      embeddingConfig: {
        id: entity.embeddingConfig.id,
        provider: entity.embeddingConfig.provider,
        model: entity.embeddingConfig.model,
        baseUrl: entity.embeddingConfig.baseUrl,
        chunkSize: entity.embeddingConfig.chunkSize,
        chunkOverlap: entity.embeddingConfig.chunkOverlap,
        apiKey: entity.embeddingConfig.apiKey,
      },
    }));
  }
}
