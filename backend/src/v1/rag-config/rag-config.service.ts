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

import { validateChatModel } from '../../common/llm/build-chat-model';

import { RagConfigEntity } from './entities/rag-config.entity';

import { RagConfigHistoryService } from '../rag-config-history/rag-config-history.service';

import {
  RagConfigNotFoundError,
  RagConfigValidationFailedError,
} from './rag-config.error';

import { ragConfigLogs } from './rag-config.log';

import { isForeignKeyViolation } from '../../common/database/postgres-error';
import { OrganizationNotFoundError } from '../organization/organization.error';
import {
  Caller,
  actingUserId,
  callerLabel,
} from '../../common/permission/caller';
import { isSettingConfig } from '../../common/permission/setting-configs';
import { assertWrite, secure } from '../../common/permission/secure';
import { ragConfigRecipe } from './rag-config.permission';

// Domain types

export interface RagConfig {
  id: string;
  organizationId: string;
  createdByUserId: string;
  provider: string;
  name: string | null;
  model: string;
  baseUrl: string | null;
  // Write-only secret, only populated when includeCredentials is requested
  apiKey?: string | null;
  prompt: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RagConfigCreateOneInput {
  caller: Caller;
  organizationId: string;
  provider: string;
  apiKey?: string;
  model: string;
  baseUrl?: string;
  name?: string;
  prompt?: string;
}

export interface RagConfigUpdateOneInput {
  caller: Caller;
  id: string;
  provider?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  name?: string | null;
  prompt?: string | null;
}

export interface RagConfigReadManyInput extends BaseReadManyInput {
  caller: Caller;
}

// Service
//
// Scoped to rag_config itself: create/validate, list, get, update,
// delete. Picking which config answers a given request is decided later,
// with the RAG backend.

@Injectable()
export class RagConfigService {
  constructor(
    @InjectRepository(RagConfigEntity)
    private readonly ragConfigRepository: Repository<RagConfigEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly ragConfigHistoryService: RagConfigHistoryService,
  ) {}

  private toRagConfig(
    entity: RagConfigEntity,
    options?: { includeCredentials?: boolean },
  ): RagConfig {
    const domainObject: RagConfig = {
      id: entity.id,
      organizationId: entity.organizationId,
      createdByUserId: entity.createdByUserId,
      provider: entity.provider,
      name: entity.name,
      model: entity.model,
      baseUrl: entity.baseUrl,
      prompt: entity.prompt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.apiKey = entity.apiKey;
    }

    return domainObject;
  }

  // Sends the provider one tiny request through LangChain before saving
  // (see validateChatModel()), so a wrong key, unknown model or
  // unreachable base URL is rejected on save, same as the embedding
  // config's embedQuery("ok") check.
  private async validate(
    provider: string,
    credentials: Record<string, any>,
    config: Record<string, any>,
    context: LogContext,
  ): Promise<void> {
    try {
      await validateChatModel(provider, credentials, config);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.errorWithContext(
        ragConfigLogs.validationFailed.replace({ provider, error: reason }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw new RagConfigValidationFailedError(reason);
    }
  }

  async createOne(values: RagConfigCreateOneInput): Promise<RagConfig> {
    const context = {
      module: 'RagConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
      provider: values.provider,
    };

    this.logger.logWithContext(
      ragConfigLogs.createOneStarting.replace({
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    // Only into an organization where the caller holds the create grant,
    // checked before the provider is called
    await assertWrite(
      this.ragConfigRepository.manager,
      ragConfigRecipe,
      'createOne',
      values.caller,
      { organizationId: values.organizationId },
    );

    // Reconstruct the credentials/config objects buildChatModel() expects
    // from the flat columns (Option A - build-chat-model.ts is unchanged).
    await this.validate(
      values.provider,
      { apiKey: values.apiKey },
      { model: values.model, baseUrl: values.baseUrl },
      context,
    );

    const entity = this.ragConfigRepository.create({
      organizationId: values.organizationId,
      createdByUserId: actingUserId(values.caller),
      provider: values.provider,
      name: values.name || null,
      model: values.model,
      baseUrl: values.baseUrl || null,
      apiKey: values.apiKey || null,
      prompt: values.prompt || null,
    });

    let saved: RagConfigEntity;
    try {
      saved = await this.ragConfigRepository.save(entity);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new OrganizationNotFoundError(values.organizationId);
      }
      throw error;
    }

    // Snapshot the new config into the append-only history. Defensive inside
    // the hook, so a history-write failure can't break the create.
    await this.ragConfigHistoryService.recordSnapshot(
      saved,
      actingUserId(values.caller),
    );

    this.logger.logWithContext(
      ragConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    return this.toRagConfig(saved);
  }

  async readMany(
    values: RagConfigReadManyInput,
  ): Promise<{ total: number; results: RagConfig[] }> {
    const context = {
      module: 'RagConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      ragConfigLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb = this.ragConfigRepository.createQueryBuilder('rag_config');
    // Only configs in organizations where this caller holds the grant
    secure(qb, ragConfigRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('rag_config.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      ragConfigLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toRagConfig(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<RagConfig> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toRagConfig(entity);
  }

  async updateOne(values: RagConfigUpdateOneInput): Promise<RagConfig> {
    const context = {
      module: 'RagConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    const entity = await this.findOwned(values.caller, values.id, 'updateOne');

    // Only re-validate when something the adapter is built from changed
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

      // Reconstruct the credentials/config objects buildChatModel() expects
      // from the flat columns (Option A - build-chat-model.ts is unchanged).
      await this.validate(provider, { apiKey }, { model, baseUrl }, context);

      entity.provider = provider;
      entity.apiKey = apiKey;
      entity.model = model;
      entity.baseUrl = baseUrl;
    }

    if (values.name !== undefined) {
      entity.name = values.name || null;
    }

    if (values.prompt !== undefined) {
      entity.prompt = values.prompt || null;
    }

    const saved = await this.ragConfigRepository.save(entity);

    // Snapshot the updated config into the append-only history. Defensive
    // inside the hook, so a history-write failure can't break the update.
    await this.ragConfigHistoryService.recordSnapshot(
      saved,
      actingUserId(values.caller),
    );

    this.logger.logWithContext(
      ragConfigLogs.updateOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
      }),
      context,
    );

    return this.toRagConfig(saved);
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'deleteOne');

    await this.ragConfigRepository.remove(entity);

    this.logger.logWithContext(
      ragConfigLogs.deleteOneComplete.replace({
        id,
        userId: callerLabel(caller),
      }),
      {
        module: 'RagConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId: callerLabel(caller),
      },
    );
  }

  /**
   * Internal-only: fetch a config with credentials included, ownership
   * checked, for the RAG backend to build a LangChain adapter with. Never
   * exposed over the API - see toRagConfig()'s redaction for the public
   * path (readOne()).
   */
  async readOneWithCredentialsForUser(
    caller: Caller,
    id: string,
  ): Promise<RagConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toRagConfig(entity, { includeCredentials: true });
  }

  /**
   * The config without its credentials, for showing which one a search
   * used. Reachable like readOneWithCredentialsForUser.
   */
  async readOneUsable(caller: Caller, id: string): Promise<RagConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toRagConfig(entity);
  }

  // A config the caller can read, or one in their own settings, which
  // they can use without reading it (Trello 8rgMr2wW)
  private async findUsable(
    caller: Caller,
    id: string,
  ): Promise<RagConfigEntity> {
    if (
      await isSettingConfig(this.ragConfigRepository.manager, caller, 'rag', id)
    ) {
      const entity = await this.ragConfigRepository.findOne({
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
  ): Promise<RagConfigEntity> {
    const entity = await secure(
      this.ragConfigRepository
        .createQueryBuilder('rag_config')
        .where('rag_config.id = :id', { id }),
      ragConfigRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        ragConfigLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'RagConfigService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new RagConfigNotFoundError(id);
    }

    return entity;
  }
}
