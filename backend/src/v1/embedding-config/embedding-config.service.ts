import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { EmbeddingConfigEntity } from './entities/embedding-config.entity';
import { UserIntegrationEmbeddingConfigEntity } from '../user-integration-embedding-config/entities/user-integration-embedding-config.entity';

import { buildEmbeddings } from './providers/build-embeddings';
import { EmbeddingElasticsearchService } from './embedding-elasticsearch.service';

import {
  EmbeddingConfigNotFoundError,
  EmbeddingConfigValidationFailedError,
} from './embedding-config.error';

import { embeddingConfigLogs } from './embedding-config.log';

// Domain types

export interface EmbeddingConfig {
  id: string;
  userId: string;
  provider: string;
  name: string | null;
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
  name?: string;
}

export interface EmbeddingConfigUpdateOneInput {
  userId: string;
  id: string;
  name?: string;
}

export interface EmbeddingConfigReadManyInput extends BaseReadManyInput {
  userId: string;
}

// Service
//
// Attaching a config to an integration (user_integration_embedding_config)
// is a separate, full first-class resource - see
// UserIntegrationEmbeddingConfigModule and
// plans/advanced-search-vector-embeddings.md. This service is scoped to
// embedding_config itself: create/validate/provision, list, get, delete.
// deleteOne() is the one place it touches attachment rows, using only the
// entity (not UserIntegrationEmbeddingConfigModule), so the modules stay
// one-directional.

@Injectable()
export class EmbeddingConfigService {
  constructor(
    @InjectRepository(EmbeddingConfigEntity)
    private readonly embeddingConfigRepository: Repository<EmbeddingConfigEntity>,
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
      name: entity.name,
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
      name: values.name || null,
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

  async updateOne(
    values: EmbeddingConfigUpdateOneInput,
  ): Promise<EmbeddingConfig> {
    const entity = await this.embeddingConfigRepository.findOne({
      where: { id: values.id, userId: values.userId },
    });

    if (!entity) {
      throw new EmbeddingConfigNotFoundError(values.id);
    }

    if (values.name !== undefined) {
      entity.name = values.name;
    }

    const saved = await this.embeddingConfigRepository.save(entity);
    return this.toEmbeddingConfig(saved);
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
   * Deletes a config and everything that only exists because of it: its
   * integration attachments (user_integration_embedding_config rows,
   * including soft-deleted ones - the foreign key would otherwise block
   * the delete) and its Elasticsearch chunk index. The rows go in one
   * transaction; the index is dropped after it commits, so a failure
   * there leaves an orphaned index (logged) rather than a config with no
   * index.
   */
  async deleteOne(userId: string, id: string): Promise<void> {
    const context = {
      module: 'EmbeddingConfigService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      userId,
      id,
    };

    const entity = await this.embeddingConfigRepository.findOne({
      where: { id, userId },
    });

    if (!entity) {
      throw new EmbeddingConfigNotFoundError(id);
    }

    await this.embeddingConfigRepository.manager.transaction(
      async (manager) => {
        const removed = await manager.delete(
          UserIntegrationEmbeddingConfigEntity,
          { embeddingConfigId: id },
        );

        this.logger.logWithContext(
          embeddingConfigLogs.deleteOneAttachmentsRemoved.replace({
            count: removed.affected ?? 0,
            id,
          }),
          context,
        );

        await manager.delete(EmbeddingConfigEntity, { id, userId });
      },
    );

    try {
      await this.embeddingElasticsearchService.deleteIndex(id);
    } catch (error) {
      this.logger.errorWithContext(
        embeddingConfigLogs.deleteOneIndexDeleteFailed.replace({
          id,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      return;
    }

    this.logger.logWithContext(
      embeddingConfigLogs.deleteOneComplete.replace({ id, userId }),
      context,
    );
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
}
