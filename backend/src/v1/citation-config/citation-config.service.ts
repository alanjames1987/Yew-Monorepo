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

import { validateReranker } from '../../common/llm/build-reranker';

import { CitationConfigEntity } from './entities/citation-config.entity';

import {
  CitationConfigNotFoundError,
  CitationConfigValidationFailedError,
} from './citation-config.error';

import { citationConfigLogs } from './citation-config.log';

// Default support-score cutoff when a config leaves minConfidence unset.
const CITATION_DEFAULT_MIN_CONFIDENCE = 0.5;

import { isForeignKeyViolation } from '../../common/database/postgres-error';
import { OrganizationNotFoundError } from '../organization/organization.error';
import {
  Caller,
  actingUserId,
  callerLabel,
} from '../../common/permission/caller';
import { isSettingConfig } from '../../common/permission/setting-configs';
import { assertWrite, secure } from '../../common/permission/secure';
import { citationConfigRecipe } from './citation-config.permission';

// Domain types

export interface CitationConfig {
  id: string;
  organizationId: string;
  createdByUserId: string;
  provider: string;
  name: string | null;
  model: string;
  baseUrl: string | null;
  // Write-only secret, only populated when includeCredentials is requested
  apiKey?: string | null;
  minConfidence: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CitationConfigCreateOneInput {
  caller: Caller;
  organizationId: string;
  provider: string;
  apiKey?: string;
  model: string;
  baseUrl?: string;
  name?: string;
  minConfidence?: number;
}

export interface CitationConfigUpdateOneInput {
  caller: Caller;
  id: string;
  provider?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  name?: string | null;
  minConfidence?: number;
}

export interface CitationConfigReadManyInput extends BaseReadManyInput {
  caller: Caller;
}

// Service
//
// Scoped to citation_config itself: create/validate, list, get, update,
// delete. Wiring a config into the summary pipeline is decided later.

@Injectable()
export class CitationConfigService {
  constructor(
    @InjectRepository(CitationConfigEntity)
    private readonly citationConfigRepository: Repository<CitationConfigEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toCitationConfig(
    entity: CitationConfigEntity,
    options?: { includeCredentials?: boolean },
  ): CitationConfig {
    const domainObject: CitationConfig = {
      id: entity.id,
      organizationId: entity.organizationId,
      createdByUserId: entity.createdByUserId,
      provider: entity.provider,
      name: entity.name,
      model: entity.model,
      baseUrl: entity.baseUrl,
      minConfidence: entity.minConfidence,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.apiKey = entity.apiKey;
    }

    return domainObject;
  }

  // Sends the provider one tiny cross-encoder request before saving (see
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
        citationConfigLogs.validationFailed.replace({
          provider,
          error: reason,
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw new CitationConfigValidationFailedError(reason);
    }
  }

  async createOne(
    values: CitationConfigCreateOneInput,
  ): Promise<CitationConfig> {
    const context = {
      module: 'CitationConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
      provider: values.provider,
    };

    this.logger.logWithContext(
      citationConfigLogs.createOneStarting.replace({
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    // Only into an organization where the caller holds the create grant,
    // checked before the provider is called
    await assertWrite(
      this.citationConfigRepository.manager,
      citationConfigRecipe,
      'createOne',
      values.caller,
      { organizationId: values.organizationId },
    );

    // Reconstruct the credentials/config objects the cross-encoder call
    // expects from the flat columns.
    await this.validate(
      values.provider,
      { apiKey: values.apiKey },
      { model: values.model, baseUrl: values.baseUrl },
      context,
    );

    const entity = this.citationConfigRepository.create({
      organizationId: values.organizationId,
      createdByUserId: actingUserId(values.caller),
      provider: values.provider,
      name: values.name || null,
      model: values.model,
      baseUrl: values.baseUrl || null,
      apiKey: values.apiKey || null,
      minConfidence: values.minConfidence ?? CITATION_DEFAULT_MIN_CONFIDENCE,
    });

    let saved: CitationConfigEntity;
    try {
      saved = await this.citationConfigRepository.save(entity);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new OrganizationNotFoundError(values.organizationId);
      }
      throw error;
    }

    this.logger.logWithContext(
      citationConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    return this.toCitationConfig(saved);
  }

  async readMany(
    values: CitationConfigReadManyInput,
  ): Promise<{ total: number; results: CitationConfig[] }> {
    const context = {
      module: 'CitationConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      citationConfigLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb =
      this.citationConfigRepository.createQueryBuilder('citation_config');
    // Only configs in organizations where this caller holds the grant
    secure(qb, citationConfigRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('citation_config.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      citationConfigLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toCitationConfig(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<CitationConfig> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toCitationConfig(entity);
  }

  async updateOne(
    values: CitationConfigUpdateOneInput,
  ): Promise<CitationConfig> {
    const context = {
      module: 'CitationConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    const entity = await this.findOwned(values.caller, values.id, 'updateOne');

    // Only re-validate when something the cross-encoder call is built from
    // changed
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

    if (values.minConfidence !== undefined) {
      entity.minConfidence = values.minConfidence;
    }

    const saved = await this.citationConfigRepository.save(entity);

    this.logger.logWithContext(
      citationConfigLogs.updateOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
      }),
      context,
    );

    return this.toCitationConfig(saved);
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'deleteOne');

    await this.citationConfigRepository.remove(entity);

    this.logger.logWithContext(
      citationConfigLogs.deleteOneComplete.replace({
        id,
        userId: callerLabel(caller),
      }),
      {
        module: 'CitationConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId: callerLabel(caller),
      },
    );
  }

  /**
   * Internal-only: fetch a config with credentials included, ownership
   * checked, for the summary pipeline to call the cross-encoder with. Never
   * exposed over the API - see toCitationConfig()'s redaction for the public
   * path (readOne()).
   */
  async readOneWithCredentialsForUser(
    caller: Caller,
    id: string,
  ): Promise<CitationConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toCitationConfig(entity, { includeCredentials: true });
  }

  /**
   * The config without its credentials, for showing which one a search
   * used. Reachable like readOneWithCredentialsForUser.
   */
  async readOneUsable(caller: Caller, id: string): Promise<CitationConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toCitationConfig(entity);
  }

  // A config the caller can read, or one in their own settings, which
  // they can use without reading it (Trello 8rgMr2wW)
  private async findUsable(
    caller: Caller,
    id: string,
  ): Promise<CitationConfigEntity> {
    if (
      await isSettingConfig(
        this.citationConfigRepository.manager,
        caller,
        'citation',
        id,
      )
    ) {
      const entity = await this.citationConfigRepository.findOne({
        where: { id },
      });
      if (entity) {
        return entity;
      }
    }
    return this.findOwned(caller, id, 'readOneWithCredentialsForUser');
  }

  // Finds a config only if this caller's grants reach it with this method,
  // so one outside their organizations is "not found"
  private async findOwned(
    caller: Caller,
    id: string,
    method:
      'readOne' | 'updateOne' | 'deleteOne' | 'readOneWithCredentialsForUser',
  ): Promise<CitationConfigEntity> {
    const entity = await secure(
      this.citationConfigRepository
        .createQueryBuilder('citation_config')
        .where('citation_config.id = :id', { id }),
      citationConfigRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        citationConfigLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'CitationConfigService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new CitationConfigNotFoundError(id);
    }

    return entity;
  }
}
