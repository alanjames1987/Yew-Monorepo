import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { EmbeddingConfigEntity } from './entities/embedding-config.entity';
import { UserIntegrationEmbeddingConfigEntity } from '../user-integration-embedding-config/entities/user-integration-embedding-config.entity';

import { buildEmbeddings } from './providers/build-embeddings';
import { EmbeddingOpenSearchService } from './embedding-opensearch.service';

import {
  EmbeddingConfigNotFoundError,
  EmbeddingConfigValidationFailedError,
} from './embedding-config.error';

import { embeddingConfigLogs } from './embedding-config.log';

// similarity metric for the OpenSearch vector index. It was never a
// user-supplied field - every config resolved to 'cosine' - so it lives
// here as a constant rather than a column/DTO field (see the
// FlattenConfigTables migration).
const DEFAULT_VECTOR_SIMILARITY = 'cosine';

import { OrganizationUserService } from '../organization-user/organization-user.service';
import { isForeignKeyViolation } from '../../common/database/postgres-error';
import { OrganizationNotFoundError } from '../organization/organization.error';
import {
  Caller,
  actingUserId,
  callerLabel,
} from '../../common/permission/caller';
import { isSettingConfig } from '../../common/permission/setting-configs';
import { assertWrite, secure } from '../../common/permission/secure';
import { embeddingConfigRecipe } from './embedding-config.permission';

// Domain types

export interface EmbeddingConfig {
  id: string;
  organizationId: string;
  createdByUserId: string;
  provider: string;
  name: string | null;
  model: string;
  baseUrl: string | null;
  chunkSize: number | null;
  chunkOverlap: number | null;
  // Write-only secret - only present when explicitly loaded with
  // credentials (see toEmbeddingConfig), never on the public read path.
  apiKey?: string;
  dimension: number | null;
  alwaysApply: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EmbeddingConfigCreateOneInput {
  caller: Caller;
  organizationId: string;
  provider: string;
  model: string;
  baseUrl?: string;
  chunkSize?: number;
  chunkOverlap?: number;
  apiKey?: string;
  name?: string;
  alwaysApply?: boolean;
}

export interface EmbeddingConfigUpdateOneInput {
  caller: Caller;
  id: string;
  name?: string;
  alwaysApply?: boolean;
}

export interface EmbeddingConfigReadManyInput extends BaseReadManyInput {
  caller: Caller;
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
    private readonly embeddingOpenSearchService: EmbeddingOpenSearchService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly organizationUserService: OrganizationUserService,
  ) {}

  // A config this caller's grants reach with this method, or null, so one
  // outside their organizations is "not found"
  private findReachable(
    caller: Caller,
    id: string,
    method:
      'readOne' | 'updateOne' | 'deleteOne' | 'readOneWithCredentialsForUser',
  ): Promise<EmbeddingConfigEntity | null> {
    return secure(
      this.embeddingConfigRepository
        .createQueryBuilder('embedding_config')
        .where('embedding_config.id = :id', { id }),
      embeddingConfigRecipe,
      method,
      caller,
    ).getOne();
  }

  private toEmbeddingConfig(
    entity: EmbeddingConfigEntity,
    options?: { includeCredentials?: boolean },
  ): EmbeddingConfig {
    const domainObject: EmbeddingConfig = {
      id: entity.id,
      organizationId: entity.organizationId,
      createdByUserId: entity.createdByUserId,
      provider: entity.provider,
      name: entity.name,
      model: entity.model,
      baseUrl: entity.baseUrl,
      chunkSize: entity.chunkSize,
      chunkOverlap: entity.chunkOverlap,
      dimension: entity.dimension,
      alwaysApply: entity.alwaysApply,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.apiKey = entity.apiKey ?? undefined;
    }

    return domainObject;
  }

  /**
   * Validation on save doubles as dimension discovery - the only
   * validation for V1. Calls embedQuery("ok") using the just-constructed
   * adapter; success gives back the vector, whose length becomes
   * `dimension`, which immediately provisions the OpenSearch index for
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
      userId: callerLabel(values.caller),
      provider: values.provider,
    };

    this.logger.logWithContext(
      embeddingConfigLogs.createOneStarting.replace({
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    // Only into an organization where the caller holds the create grant,
    // checked before the provider is called
    await assertWrite(
      this.embeddingConfigRepository.manager,
      embeddingConfigRecipe,
      'createOne',
      values.caller,
      { organizationId: values.organizationId },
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
        { apiKey: values.apiKey },
        { model: values.model, baseUrl: values.baseUrl },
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
      organizationId: values.organizationId,
      createdByUserId: actingUserId(values.caller),
      provider: values.provider,
      name: values.name || null,
      model: values.model,
      baseUrl: values.baseUrl ?? null,
      chunkSize: values.chunkSize ?? null,
      chunkOverlap: values.chunkOverlap ?? null,
      apiKey: values.apiKey ?? null,
      dimension,
      alwaysApply: values.alwaysApply ?? false,
    });

    let saved: EmbeddingConfigEntity;
    try {
      saved = await this.embeddingConfigRepository.save(entity);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new OrganizationNotFoundError(values.organizationId);
      }
      throw error;
    }

    await this.embeddingOpenSearchService.provisionIndex(
      saved.id,
      dimension,
      DEFAULT_VECTOR_SIMILARITY,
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
        userId: callerLabel(values.caller),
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
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      embeddingConfigLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb =
      this.embeddingConfigRepository.createQueryBuilder('embedding_config');
    // Only configs in organizations where this caller holds the grant
    secure(qb, embeddingConfigRecipe, 'readMany', values.caller);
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

  /**
   * Every config marked Always Apply in any organization this user is in,
   * unpaginated - the set
   * UserIntegrationEmbeddingConfigService.attachAlwaysApplyConfigs attaches
   * to a newly created integration.
   */
  async readManyAlwaysApply(userId: string): Promise<EmbeddingConfig[]> {
    const organizationIds =
      await this.organizationUserService.readOrganizationIdsForUser(userId);
    if (!organizationIds.length) {
      return [];
    }

    const entities = await this.embeddingConfigRepository.find({
      where: { organizationId: In(organizationIds), alwaysApply: true },
      order: { createdAt: 'ASC' },
    });

    return entities.map((entity) => this.toEmbeddingConfig(entity));
  }

  async updateOne(
    values: EmbeddingConfigUpdateOneInput,
  ): Promise<EmbeddingConfig> {
    const entity = await this.findReachable(
      values.caller,
      values.id,
      'updateOne',
    );

    if (!entity) {
      throw new EmbeddingConfigNotFoundError(values.id);
    }

    if (values.name !== undefined) {
      entity.name = values.name;
    }

    if (values.alwaysApply !== undefined) {
      entity.alwaysApply = values.alwaysApply;
    }

    const saved = await this.embeddingConfigRepository.save(entity);
    return this.toEmbeddingConfig(saved);
  }

  async readOne(caller: Caller, id: string): Promise<EmbeddingConfig> {
    const entity = await this.findReachable(caller, id, 'readOne');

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
   * the delete) and its OpenSearch chunk index. The rows go in one
   * transaction; the index is dropped after it commits, so a failure
   * there leaves an orphaned index (logged) rather than a config with no
   * index.
   */
  async deleteOne(caller: Caller, id: string): Promise<void> {
    const userId = callerLabel(caller);
    const context = {
      module: 'EmbeddingConfigService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      userId,
      id,
    };

    const entity = await this.findReachable(caller, id, 'deleteOne');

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

        await manager.delete(EmbeddingConfigEntity, { id });
      },
    );

    try {
      await this.embeddingOpenSearchService.deleteIndex(id);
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
    caller: Caller,
    id: string,
  ): Promise<EmbeddingConfig> {
    // A config in their own settings can be used without being readable
    // (Trello 8rgMr2wW)
    const entity =
      (await this.findReachable(caller, id, 'readOneWithCredentialsForUser')) ??
      ((await isSettingConfig(
        this.embeddingConfigRepository.manager,
        caller,
        'embedding',
        id,
      ))
        ? await this.embeddingConfigRepository.findOne({ where: { id } })
        : null);

    if (!entity) {
      throw new EmbeddingConfigNotFoundError(id);
    }

    return this.toEmbeddingConfig(entity, { includeCredentials: true });
  }
}
