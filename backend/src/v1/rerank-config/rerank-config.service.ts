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

import { isForeignKeyViolation } from '../../common/database/postgres-error';
import { OrganizationNotFoundError } from '../organization/organization.error';
import {
  Caller,
  actingUserId,
  callerLabel,
} from '../../common/permission/caller';
import { isSettingConfig } from '../../common/permission/setting-configs';
import { assertWrite, secure } from '../../common/permission/secure';
import { rerankConfigRecipe } from './rerank-config.permission';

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
  caller: Caller;
  organizationId: string;
  provider: string;
  apiKey?: string;
  model: string;
  baseUrl?: string;
  name?: string;
  topN?: number;
  candidateLimit?: number;
}

export interface RerankConfigUpdateOneInput {
  caller: Caller;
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
  caller: Caller;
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
      userId: callerLabel(values.caller),
      provider: values.provider,
    };

    this.logger.logWithContext(
      rerankConfigLogs.createOneStarting.replace({
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    // Only into an organization where the caller holds the create grant,
    // checked before the provider is called
    await assertWrite(
      this.rerankConfigRepository.manager,
      rerankConfigRecipe,
      'createOne',
      values.caller,
      { organizationId: values.organizationId },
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
      organizationId: values.organizationId,
      createdByUserId: actingUserId(values.caller),
      provider: values.provider,
      name: values.name || null,
      model: values.model,
      baseUrl: values.baseUrl || null,
      apiKey: values.apiKey || null,
      topN: values.topN ?? null,
      candidateLimit,
    });

    let saved: RerankConfigEntity;
    try {
      saved = await this.rerankConfigRepository.save(entity);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new OrganizationNotFoundError(values.organizationId);
      }
      throw error;
    }

    this.logger.logWithContext(
      rerankConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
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
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      rerankConfigLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb = this.rerankConfigRepository.createQueryBuilder('rerank_config');
    // Only configs in organizations where this caller holds the grant
    secure(qb, rerankConfigRecipe, 'readMany', values.caller);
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

  async readOne(caller: Caller, id: string): Promise<RerankConfig> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toRerankConfig(entity);
  }

  async updateOne(values: RerankConfigUpdateOneInput): Promise<RerankConfig> {
    const context = {
      module: 'RerankConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    const entity = await this.findOwned(values.caller, values.id, 'updateOne');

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
        userId: callerLabel(values.caller),
      }),
      context,
    );

    return this.toRerankConfig(saved);
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'deleteOne');

    await this.rerankConfigRepository.remove(entity);

    this.logger.logWithContext(
      rerankConfigLogs.deleteOneComplete.replace({
        id,
        userId: callerLabel(caller),
      }),
      {
        module: 'RerankConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId: callerLabel(caller),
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
    caller: Caller,
    id: string,
  ): Promise<RerankConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toRerankConfig(entity, { includeCredentials: true });
  }

  /**
   * The config without its credentials, for showing which one a search
   * used. Reachable like readOneWithCredentialsForUser.
   */
  async readOneUsable(caller: Caller, id: string): Promise<RerankConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toRerankConfig(entity);
  }

  // A config the caller can read, or one in their own settings, which
  // they can use without reading it (Trello 8rgMr2wW)
  private async findUsable(
    caller: Caller,
    id: string,
  ): Promise<RerankConfigEntity> {
    if (
      await isSettingConfig(
        this.rerankConfigRepository.manager,
        caller,
        'rerank',
        id,
      )
    ) {
      const entity = await this.rerankConfigRepository.findOne({
        where: { id },
      });
      if (entity) {
        return entity;
      }
    }
    return this.findOwned(caller, id, 'readOneWithCredentialsForUser');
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

  // Finds a config only if this caller's grants reach it with this method,
  // so one outside their organizations is "not found"
  private async findOwned(
    caller: Caller,
    id: string,
    method:
      'readOne' | 'updateOne' | 'deleteOne' | 'readOneWithCredentialsForUser',
  ): Promise<RerankConfigEntity> {
    const entity = await secure(
      this.rerankConfigRepository
        .createQueryBuilder('rerank_config')
        .where('rerank_config.id = :id', { id }),
      rerankConfigRecipe,
      method,
      caller,
    ).getOne();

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
