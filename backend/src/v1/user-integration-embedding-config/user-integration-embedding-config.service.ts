import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { UserIntegrationService } from '../user-integration/user-integration.service';
import { EmbeddingConfigService } from '../embedding-config/embedding-config.service';
import { OrganizationUserService } from '../organization-user/organization-user.service';

import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';

import {
  UserIntegrationEmbeddingConfigNotFoundError,
  UserIntegrationEmbeddingConfigAlreadyExistsError,
} from './user-integration-embedding-config.error';

import { userIntegrationEmbeddingConfigLogs } from './user-integration-embedding-config.log';
import { Caller, systemCaller } from '../../common/permission/caller';
import { assertWrite, secure } from '../../common/permission/secure';
import { userIntegrationEmbeddingConfigRecipe } from './user-integration-embedding-config.permission';

// Domain types

export interface UserIntegrationEmbeddingConfig {
  id: string;
  userId: string;
  userIntegrationId: string;
  embeddingConfigId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserIntegrationEmbeddingConfigCreateOneInput {
  caller: Caller;
  userIntegrationId: string;
  embeddingConfigId: string;
}

export interface UserIntegrationEmbeddingConfigReadManyInput extends BaseReadManyInput {
  caller: Caller;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  inEmbeddingConfigIds?: string[];
  ninEmbeddingConfigIds?: string[];
}

export interface UserIntegrationEmbeddingConfigDeleteOneInput {
  caller: Caller;
  id: string;
}

// Internal-only shape for the indexer - the full embedding_config (with
// credentials) an attachment points at, loaded via this entity's own
// relation rather than by calling EmbeddingConfigService, so this module
// doesn't need a dependency back on EmbeddingConfigService for this read.
export interface AttachedEmbeddingConfig {
  attachmentId: string;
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
    // forwardRef: UserIntegrationService calls back into this service to
    // attach always-apply configs to a new integration (see
    // attachAlwaysApplyConfigs below), so the two depend on each other.
    @Inject(forwardRef(() => UserIntegrationService))
    private readonly userIntegrationService: UserIntegrationService,
    private readonly embeddingConfigService: EmbeddingConfigService,
    private readonly embeddingReindexProducer: EmbeddingReindexProducer,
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

    // The integration has to be one the caller could update, and the
    // config one they could read (the recipe's references), or either is
    // "not found"
    await assertWrite(
      this.repository.manager,
      userIntegrationEmbeddingConfigRecipe,
      'createOne',
      values.caller,
      {
        userIntegrationId: values.userIntegrationId,
        embeddingConfigId: values.embeddingConfigId,
      },
    );

    // The parent lookup that denormalized fields get copied from below -
    // every parent id a child needs comes from its immediate parent's own
    // row, not from request input (see
    // plans/advanced-search-vector-embeddings.md). Already checked above.
    const userIntegration = await this.userIntegrationService.readOne({
      caller: systemCaller(
        'UserIntegrationEmbeddingConfigService.createOne, after assertWrite',
      ),
      id: values.userIntegrationId,
    });

    const entity = this.repository.create({
      userId: userIntegration.userId,
      userIntegrationId: values.userIntegrationId,
      embeddingConfigId: values.embeddingConfigId,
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

      // Backfill existing content against the new attachment right away,
      // rather than only embedding content that arrives from here on. Done
      // here rather than in the controller so every attachment gets it,
      // whoever creates it (the HTTP endpoint, or attachAlwaysApplyConfigs
      // for a new integration - where it also covers anything a first sync
      // ingested before the attachment existed). This only enqueues page 0
      // and returns - see EmbeddingReindexProducer/EmbeddingReindexProcessor.
      // A failed enqueue doesn't fail the attach: the row is still valid on
      // its own, and POST reindex/:userIntegrationId is the recovery path.
      await this.enqueueReindexAfterAttach(saved, context);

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

  private async enqueueReindexAfterAttach(
    saved: UserIntegrationEmbeddingConfigEntity,
    context: LogContext,
  ): Promise<void> {
    try {
      await this.embeddingReindexProducer.enqueueReindex(
        saved.userIntegrationId,
      );
    } catch (reindexError) {
      this.logger.errorWithContext(
        userIntegrationEmbeddingConfigLogs.createOneAutoReindexFailed.replace({
          userIntegrationId: saved.userIntegrationId,
          embeddingConfigId: saved.embeddingConfigId,
          error:
            reindexError instanceof Error
              ? reindexError.message
              : String(reindexError),
        }),
        reindexError instanceof Error ? reindexError.stack || '' : '',
        context,
      );
    }
  }

  /**
   * Attaches every embedding config the user has marked Always Apply to a
   * newly created integration. Called by UserIntegrationService.createOne,
   * so it covers every way an integration gets created (the HTTP endpoint,
   * the OAuth callback, the CLI). Each attachment goes through createOne
   * above - ownership checks, logging and the backfill reindex included.
   *
   * Best effort: the integration already exists by the time this runs, so
   * one config failing to attach is logged and skipped rather than failing
   * the integration's creation. The user can still attach it by hand.
   */
  async attachAlwaysApplyConfigs(
    userId: string,
    // The integration's organization: only its configs are attached (Trello
    // ejNdM3Ei), so content is never embedded with another organization's
    // key or into its index
    organizationId: string,
    userIntegrationId: string,
  ): Promise<UserIntegrationEmbeddingConfig[]> {
    const context = {
      module: 'UserIntegrationEmbeddingConfigService',
      method: 'attachAlwaysApplyConfigs',
      ...this.contextService.getLoggingContext(),
      userId,
      userIntegrationId,
    };

    const configs =
      await this.embeddingConfigService.readManyAlwaysApply(organizationId);

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.attachAlwaysApplyConfigsStarting.replace(
        { userIntegrationId, count: configs.length },
      ),
      context,
    );

    const attached: UserIntegrationEmbeddingConfig[] = [];
    for (const config of configs) {
      try {
        attached.push(
          await this.createOne({
            caller: systemCaller(
              'attachAlwaysApplyConfigs, for a new integration of this user',
            ),
            userIntegrationId,
            embeddingConfigId: config.id,
          }),
        );
      } catch (error) {
        this.logger.errorWithContext(
          userIntegrationEmbeddingConfigLogs.attachAlwaysApplyConfigsOneFailed.replace(
            {
              userIntegrationId,
              embeddingConfigId: config.id,
              error: error instanceof Error ? error.message : String(error),
            },
          ),
          error instanceof Error ? error.stack || '' : '',
          context,
        );
      }
    }

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.attachAlwaysApplyConfigsComplete.replace(
        { userIntegrationId, count: attached.length },
      ),
      context,
    );

    return attached;
  }

  async readMany(
    values: UserIntegrationEmbeddingConfigReadManyInput,
  ): Promise<{ total: number; results: UserIntegrationEmbeddingConfig[] }> {
    const context = {
      module: 'UserIntegrationEmbeddingConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.readManyStarting,
      context,
    );

    const qb = this.repository.createQueryBuilder(
      'user_integration_embedding_config',
    );
    // Only attachments this caller's grants reach. user_id is the
    // integration's owner.
    secure(qb, userIntegrationEmbeddingConfigRecipe, 'readMany', values.caller);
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
    caller: Caller,
    id: string,
  ): Promise<UserIntegrationEmbeddingConfig> {
    const entity = await secure(
      this.repository
        .createQueryBuilder('user_integration_embedding_config')
        .where('user_integration_embedding_config.id = :id', { id }),
      userIntegrationEmbeddingConfigRecipe,
      'readOne',
      caller,
    ).getOne();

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

  /**
   * Called by UserIntegrationService.deleteOne: a deleted integration's
   * embedding config links go with it, like its content. No permission
   * check here: the caller already checked it may delete the integration.
   */
  async softDeleteByUserIntegrationId(
    userIntegrationId: string,
  ): Promise<void> {
    const result = await this.repository.softDelete({ userIntegrationId });
    this.logger.logWithContext(
      userIntegrationEmbeddingConfigLogs.softDeleteByUserIntegrationIdComplete.replace(
        {
          count: result.affected ?? 0,
          userIntegrationId,
        },
      ),
      {
        module: 'UserIntegrationEmbeddingConfigService',
        method: 'softDeleteByUserIntegrationId',
        ...this.contextService.getLoggingContext(),
        userIntegrationId,
      },
    );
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

    const entity = await secure(
      this.repository
        .createQueryBuilder('user_integration_embedding_config')
        .where('user_integration_embedding_config.id = :id', {
          id: values.id,
        }),
      userIntegrationEmbeddingConfigRecipe,
      'deleteOne',
      values.caller,
    ).getOne();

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
      relations: {
        embeddingConfig: true,
      },
    });

    return entities.map((entity) => ({
      attachmentId: entity.id,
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
