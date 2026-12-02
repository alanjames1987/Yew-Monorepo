import { Injectable } from '@nestjs/common';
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

import {
  validateReranker,
  RERANK_DEFAULT_CANDIDATE_LIMIT,
} from '../../common/llm/build-reranker';

import { RerankConfigEntity } from './entities/rerank-config.entity';

import {
  RerankConfigNotFoundError,
  RerankConfigValidationFailedError,
} from './rerank-config.error';

import { rerankConfigLogs } from './rerank-config.log';

import { OrganizationUserService } from '../organization-user/organization-user.service';

// Domain types

export interface RerankConfig {
  id: string;
  organizationId: string;
  createdByUserId: string;
  provider: string;
  name: string | null;
  model: string;
  baseUrl: string | null;
  // Write-only secret, only populated when includeCredentials is requested
  apiKey?: string | null;
  topN: number | null;
  candidateLimit: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface RerankConfigCreateOneInput {
  userId: string;
  provider: string;
  apiKey?: string;
  model: string;
  baseUrl?: string;
  name?: string;
  topN?: number;
  candidateLimit?: number;
}

export interface RerankConfigUpdateOneInput {
  userId: string;
  id: string;
  provider?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  name?: string | null;
  topN?: number | null;
  candidateLimit?: number;
}

export interface RerankConfigReadManyInput extends BaseReadManyInput {
  userId: string;
}

// Service
//
// Scoped to rerank_config itself: create/validate, list, get, update,
// delete. Wiring a config into the search pipeline is decided later.

@Injectable()
export class RerankConfigService {
  constructor(
    @InjectRepository(RerankConfigEntity)
    private readonly rerankConfigRepository: Repository<RerankConfigEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly organizationUserService: OrganizationUserService,
  ) {}

  private toRerankConfig(
    entity: RerankConfigEntity,
    options?: { includeCredentials?: boolean },
  ): RerankConfig {
    const domainObject: RerankConfig = {
      id: entity.id,
      organizationId: entity.organizationId,
      createdByUserId: entity.createdByUserId,
      provider: entity.provider,
      name: entity.name,
      model: entity.model,
      baseUrl: entity.baseUrl,
      topN: entity.topN,
      candidateLimit: entity.candidateLimit,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.apiKey = entity.apiKey;
    }

    return domainObject;
  }

  // Sends the provider one tiny rerank request before saving (see
  // validateReranker()), so a wrong key, unknown model or unreachable base
  // URL is rejected on save, same as the rag config's validateChatModel()
  // check.
  private async validate(
    provider: string,
    credentials: Record<string, any>,
    config: Record<string, any>,
    context: LogContext,
  ): Promise<void> {
    try {
      await validateReranker(provider, credentials, config);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.errorWithContext(
        rerankConfigLogs.validationFailed.replace({ provider, error: reason }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw new RerankConfigValidationFailedError(reason);
    }
  }

  async createOne(values: RerankConfigCreateOneInput): Promise<RerankConfig> {
    const context = {
      module: 'RerankConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
      provider: values.provider,
    };

    this.logger.logWithContext(
      rerankConfigLogs.createOneStarting.replace({
        userId: values.userId,
        provider: values.provider,
      }),
      context,
    );

    const candidateLimit =
      values.candidateLimit ?? RERANK_DEFAULT_CANDIDATE_LIMIT;
    this.assertCandidateLimitGteTopN(candidateLimit, values.topN ?? null);

    // Reconstruct the credentials/config objects rerank() expects from the
    // flat columns.
    await this.validate(
      values.provider,
      { apiKey: values.apiKey },
      { model: values.model, baseUrl: values.baseUrl },
      context,
    );

    const entity = this.rerankConfigRepository.create({
      organizationId:
        await this.organizationUserService.readOrganizationIdForUser(
          values.userId,
        ),
      createdByUserId: values.userId,
      provider: values.provider,
      name: values.name || null,
      model: values.model,
      baseUrl: values.baseUrl || null,
      apiKey: values.apiKey || null,
      topN: values.topN ?? null,
      candidateLimit,
    });

    const saved = await this.rerankConfigRepository.save(entity);

    this.logger.logWithContext(
      rerankConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: values.userId,
        provider: values.provider,
      }),
      context,
    );

    return this.toRerankConfig(saved);
  }

  async readMany(
    values: RerankConfigReadManyInput,
  ): Promise<{ total: number; results: RerankConfig[] }> {
    const context = {
      module: 'RerankConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      rerankConfigLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb = this.rerankConfigRepository.createQueryBuilder('rerank_config');
    const organizationId =
      await this.organizationUserService.readOrganizationIdForUser(
        values.userId,
      );
    qb.where('rerank_config.organization_id = :organizationId', {
      organizationId,
    });
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('rerank_config.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      rerankConfigLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toRerankConfig(entity)),
    };
  }

  async readOne(userId: string, id: string): Promise<RerankConfig> {
    const entity = await this.findOwned(userId, id);
    return this.toRerankConfig(entity);
  }

  async updateOne(values: RerankConfigUpdateOneInput): Promise<RerankConfig> {
    const context = {
      module: 'RerankConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    const entity = await this.findOwned(values.userId, values.id);

    // Only re-validate when something rerank() is built from changed
    if (
      values.provider !== undefined ||
      values.apiKey !== undefined ||
      values.model !== undefined ||
      values.baseUrl !== undefined
    ) {
      const provider = values.provider ?? entity.provider;
      const apiKey = values.apiKey ?? entity.apiKey;
      const model = values.model ?? entity.model;
      const baseUrl = values.baseUrl ?? entity.baseUrl;

      await this.validate(provider, { apiKey }, { model, baseUrl }, context);

      entity.provider = provider;
      entity.apiKey = apiKey;
      entity.model = model;
      entity.baseUrl = baseUrl;
    }

    if (values.name !== undefined) {
      entity.name = values.name || null;
    }

    if (values.topN !== undefined) {
      entity.topN = values.topN ?? null;
    }

    if (values.candidateLimit !== undefined) {
      entity.candidateLimit = values.candidateLimit;
    }

    this.assertCandidateLimitGteTopN(entity.candidateLimit, entity.topN);

    const saved = await this.rerankConfigRepository.save(entity);

    this.logger.logWithContext(
      rerankConfigLogs.updateOneComplete.replace({
        id: saved.id,
        userId: values.userId,
      }),
      context,
    );

    return this.toRerankConfig(saved);
  }

  async deleteOne(userId: string, id: string): Promise<void> {
    const entity = await this.findOwned(userId, id);

    await this.rerankConfigRepository.remove(entity);

    this.logger.logWithContext(
      rerankConfigLogs.deleteOneComplete.replace({ id, userId }),
      {
        module: 'RerankConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId,
      },
    );
  }

  /**
   * Internal-only: fetch a config with credentials included, ownership
   * checked, for the search pipeline to call rerank() with. Never exposed
   * over the API - see toRerankConfig()'s redaction for the public path
   * (readOne()).
   */
  async readOneWithCredentialsForUser(
    userId: string,
    id: string,
  ): Promise<RerankConfig> {
    const entity = await this.findOwned(userId, id);
    return this.toRerankConfig(entity, { includeCredentials: true });
  }

  // The reranker can't return more results than it was given to consider,
  // so the candidate window must be at least topN (when topN is set).
  private assertCandidateLimitGteTopN(
    candidateLimit: number,
    topN: number | null,
  ): void {
    if (topN != null && candidateLimit < topN) {
      throw new RerankConfigValidationFailedError(
        `candidateLimit (${candidateLimit}) must be greater than or equal to topN (${topN})`,
      );
    }
  }

  private async findOwned(
    userId: string,
    id: string,
  ): Promise<RerankConfigEntity> {
    const organizationId =
      await this.organizationUserService.readOrganizationIdForUser(userId);
    const entity = await this.rerankConfigRepository.findOne({
      where: { id, organizationId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        rerankConfigLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'RerankConfigService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new RerankConfigNotFoundError(id);
    }

    return entity;
  }
}
