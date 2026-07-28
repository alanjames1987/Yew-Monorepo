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

import { EmbeddingConfigEntity } from './entities/embedding-config.entity';
import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';

import { buildEmbeddings } from './providers/build-embeddings';
import { EmbeddingElasticsearchService } from './embedding-elasticsearch.service';

import {
  EmbeddingConfigNotFoundError,
  EmbeddingConfigValidationFailedError,
  UserIntegrationEmbeddingConfigAlreadyAttachedError,
  UserIntegrationEmbeddingConfigNotFoundError,
} from './embedding-config.error';

import { embeddingConfigLogs } from './embedding-config.log';

// Domain types

export interface EmbeddingConfig {
  id: string;
  userId: string;
  provider: string;
  credentials?: Record<string, any>;
  config: Record<string, any>;
  dimension: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface EmbeddingConfigCreateOneInput {
  userId: string;
  provider: string;
  credentials: Record<string, any>;
  config: Record<string, any>;
}

export interface EmbeddingConfigReadManyInput extends BaseReadManyInput {
  userId: string;
}

export interface UserIntegrationEmbeddingConfigAttachInput {
  userId: string;
  userIntegrationId: string;
  embeddingConfigId: string;
}

// Service

@Injectable()
export class EmbeddingConfigService {
  constructor(
    @InjectRepository(EmbeddingConfigEntity)
    private readonly embeddingConfigRepository: Repository<EmbeddingConfigEntity>,
    @InjectRepository(UserIntegrationEmbeddingConfigEntity)
    private readonly attachmentRepository: Repository<UserIntegrationEmbeddingConfigEntity>,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly embeddingElasticsearchService: EmbeddingElasticsearchService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toEmbeddingConfig(
    entity: EmbeddingConfigEntity,
    options?: { includeCredentials?: boolean },
  ): EmbeddingConfig {
    const domainObject: EmbeddingConfig = {
      id: entity.id,
      userId: entity.userId,
      provider: entity.provider,
      config: entity.config,
      dimension: entity.dimension,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.credentials = entity.credentials;
    }

    return domainObject;
  }

  /**
   * Validation on save doubles as dimension discovery - the only
   * validation for V1. Calls embedQuery("ok") using the just-constructed
   * adapter; success gives back the vector, whose length becomes
   * `dimension`, which immediately provisions the Elasticsearch index for
   * this config. One atomic flow, not three separate steps - see
   * plans/advanced-search-vector-embeddings.md.
   */
  async createOne(
    values: EmbeddingConfigCreateOneInput,
  ): Promise<EmbeddingConfig> {
    const context = {
      module: 'EmbeddingConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
      provider: values.provider,
    };

    this.logger.logWithContext(
      embeddingConfigLogs.createOneStarting.replace({
        userId: values.userId,
        provider: values.provider,
      }),
      context,
    );

    this.logger.logWithContext(
      embeddingConfigLogs.createOneValidating.replace({
        provider: values.provider,
      }),
      context,
    );

    let dimension: number;
    try {
      const embeddings = await buildEmbeddings(
        values.provider,
        values.credentials,
        values.config,
      );
      const vector = await embeddings.embedQuery('ok');
      dimension = vector.length;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.errorWithContext(
        embeddingConfigLogs.createOneValidationFailed.replace({
          provider: values.provider,
          error: reason,
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw new EmbeddingConfigValidationFailedError(reason);
    }

    const entity = this.embeddingConfigRepository.create({
      userId: values.userId,
      provider: values.provider,
      credentials: values.credentials || {},
      config: values.config || {},
      dimension,
    });

    const saved = await this.embeddingConfigRepository.save(entity);

    await this.embeddingElasticsearchService.provisionIndex(
      saved.id,
      dimension,
      values.config?.similarity || 'cosine',
    );

    this.logger.logWithContext(
      embeddingConfigLogs.createOneIndexProvisioned.replace({
        index: `embedding_chunks_${saved.id}`,
        dimension,
        id: saved.id,
      }),
      context,
    );

    this.logger.logWithContext(
      embeddingConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: values.userId,
        provider: values.provider,
        dimension,
      }),
      context,
    );

    return this.toEmbeddingConfig(saved);
  }

  async readMany(
    values: EmbeddingConfigReadManyInput,
  ): Promise<{ total: number; results: EmbeddingConfig[] }> {
    const context = {
      module: 'EmbeddingConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      embeddingConfigLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb =
      this.embeddingConfigRepository.createQueryBuilder('embedding_config');
    qb.where('embedding_config.user_id = :userId', { userId: values.userId });
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('embedding_config.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      embeddingConfigLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toEmbeddingConfig(entity)),
    };
  }

  async readOne(userId: string, id: string): Promise<EmbeddingConfig> {
    const entity = await this.embeddingConfigRepository.findOne({
      where: { id, userId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        embeddingConfigLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'EmbeddingConfigService',
          method: 'readOne',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new EmbeddingConfigNotFoundError(id);
    }

    return this.toEmbeddingConfig(entity);
  }

  /**
   * Internal-only: fetch a config with credentials included, ownership
   * checked, for the search service to build a LangChain adapter with to
   * embed a query. Never exposed over the API - see
   * toEmbeddingConfig()'s redaction for the public path (readOne()).
   * Ownership matters here because embeddingConfigIds arrive directly on
   * a search request - without this check a request could probe another
   * user's config id and run a vector search using their credentials.
   */
  async readOneWithCredentialsForUser(
    userId: string,
    id: string,
  ): Promise<EmbeddingConfig> {
    const entity = await this.embeddingConfigRepository.findOne({
      where: { id, userId },
    });

    if (!entity) {
      throw new EmbeddingConfigNotFoundError(id);
    }

    return this.toEmbeddingConfig(entity, { includeCredentials: true });
  }

  /**
   * Every embedding_config currently attached to a user integration - the
   * only place vector-search/indexing selection happens (see
   * plans/advanced-search-vector-embeddings.md
   * "user_integration_embedding_config"). Internal-only, used by the
   * indexer; not user-scoped since it's always called with an
   * already-validated userIntegrationId.
   */
  async readManyAttached(
    userIntegrationId: string,
  ): Promise<EmbeddingConfig[]> {
    const attachments = await this.attachmentRepository.find({
      where: { userIntegrationId },
      relations: ['embeddingConfig'],
    });

    return attachments.map((attachment) =>
      this.toEmbeddingConfig(attachment.embeddingConfig, {
        includeCredentials: true,
      }),
    );
  }

  /**
   * Public (API-facing) list of configs attached to an integration -
   * ownership-checked and credential-redacted, unlike
   * readManyAttached() which is for internal indexer use only.
   */
  async readManyAttachedForUser(
    userId: string,
    userIntegrationId: string,
  ): Promise<EmbeddingConfig[]> {
    await this.userIntegrationService.readOne({
      user: { id: userId },
      id: userIntegrationId,
    });

    const attachments = await this.attachmentRepository.find({
      where: { userIntegrationId },
      relations: ['embeddingConfig'],
    });

    return attachments.map((attachment) =>
      this.toEmbeddingConfig(attachment.embeddingConfig),
    );
  }

  async attach(values: UserIntegrationEmbeddingConfigAttachInput): Promise<{
    id: string;
    userIntegrationId: string;
    embeddingConfigId: string;
    createdAt: Date;
  }> {
    const context = {
      module: 'EmbeddingConfigService',
      method: 'attach',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: values.userIntegrationId,
      embeddingConfigId: values.embeddingConfigId,
    };

    this.logger.logWithContext(
      embeddingConfigLogs.attachStarting.replace({
        userIntegrationId: values.userIntegrationId,
        embeddingConfigId: values.embeddingConfigId,
      }),
      context,
    );

    // Verify ownership of both sides before attaching - throws
    // UserIntegrationNotFoundError / EmbeddingConfigNotFoundError if
    // either doesn't belong to this user.
    await this.userIntegrationService.readOne({
      user: { id: values.userId },
      id: values.userIntegrationId,
    });
    await this.readOne(values.userId, values.embeddingConfigId);

    const entity = this.attachmentRepository.create({
      userIntegrationId: values.userIntegrationId,
      embeddingConfigId: values.embeddingConfigId,
    });

    try {
      const saved = await this.attachmentRepository.save(entity);

      this.logger.logWithContext(
        embeddingConfigLogs.attachComplete.replace({
          userIntegrationId: values.userIntegrationId,
          embeddingConfigId: values.embeddingConfigId,
        }),
        context,
      );

      return {
        id: saved.id,
        userIntegrationId: saved.userIntegrationId,
        embeddingConfigId: saved.embeddingConfigId,
        createdAt: saved.createdAt,
      };
    } catch (error: any) {
      // Postgres unique_violation on (userIntegrationId, embeddingConfigId) -
      // same precise check as UserIntegrationContentService.createOne,
      // rather than treating any QueryFailedError as "already attached".
      const pgCode = error?.code || error?.driverError?.code;
      if (pgCode === '23505') {
        this.logger.errorWithContext(
          embeddingConfigLogs.attachAlreadyExistsError.replace({
            userIntegrationId: values.userIntegrationId,
            embeddingConfigId: values.embeddingConfigId,
          }),
          '',
          context,
        );
        throw new UserIntegrationEmbeddingConfigAlreadyAttachedError(
          values.userIntegrationId,
          values.embeddingConfigId,
        );
      }
      throw error;
    }
  }

  async detach(
    values: UserIntegrationEmbeddingConfigAttachInput,
  ): Promise<void> {
    const context = {
      module: 'EmbeddingConfigService',
      method: 'detach',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: values.userIntegrationId,
      embeddingConfigId: values.embeddingConfigId,
    };

    this.logger.logWithContext(
      embeddingConfigLogs.detachStarting.replace({
        userIntegrationId: values.userIntegrationId,
        embeddingConfigId: values.embeddingConfigId,
      }),
      context,
    );

    // Verify ownership of the integration before detaching.
    await this.userIntegrationService.readOne({
      user: { id: values.userId },
      id: values.userIntegrationId,
    });

    const result = await this.attachmentRepository.delete({
      userIntegrationId: values.userIntegrationId,
      embeddingConfigId: values.embeddingConfigId,
    });

    if (!result.affected) {
      this.logger.errorWithContext(
        embeddingConfigLogs.detachNotFoundError.replace({
          userIntegrationId: values.userIntegrationId,
          embeddingConfigId: values.embeddingConfigId,
        }),
        '',
        context,
      );
      throw new UserIntegrationEmbeddingConfigNotFoundError(
        values.userIntegrationId,
        values.embeddingConfigId,
      );
    }

    this.logger.logWithContext(
      embeddingConfigLogs.detachComplete.replace({
        userIntegrationId: values.userIntegrationId,
        embeddingConfigId: values.embeddingConfigId,
      }),
      context,
    );
  }
}
