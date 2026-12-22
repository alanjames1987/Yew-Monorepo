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

import { AgentConfigEntity } from './entities/agent-config.entity';

import { AgentConfigHistoryService } from './agent-config-history.service';

import {
  AgentConfigNotFoundError,
  AgentConfigValidationFailedError,
} from './agent-config.error';

import { agentConfigLogs } from './agent-config.log';

import { isForeignKeyViolation } from '../../common/database/postgres-error';
import { OrganizationNotFoundError } from '../organization/organization.error';
import {
  Caller,
  actingUserId,
  callerLabel,
} from '../../common/permission/caller';
import { isSettingConfig } from '../../common/permission/setting-configs';
import { assertWrite, secure } from '../../common/permission/secure';
import { agentConfigRecipe } from './agent-config.permission';

// Domain types

export interface AgentConfig {
  id: string;
  organizationId: string;
  createdByUserId: string;
  provider: string;
  name: string | null;
  model: string;
  baseUrl: string | null;
  // Write-only secret - only present on the credentials-included read.
  apiKey?: string | null;
  prompt: string | null;
  maxSteps: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentConfigCreateOneInput {
  caller: Caller;
  organizationId: string;
  provider: string;
  apiKey?: string;
  model: string;
  baseUrl?: string;
  name?: string;
  prompt?: string;
  maxSteps?: number;
}

export interface AgentConfigUpdateOneInput {
  caller: Caller;
  id: string;
  provider?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  name?: string | null;
  prompt?: string | null;
  maxSteps?: number;
}

export interface AgentConfigReadManyInput extends BaseReadManyInput {
  caller: Caller;
}

// Service
//
// Scoped to agent_config itself: create/validate, list, get, update,
// delete. How the agent backend picks and runs a config (including
// enforcing maxSteps) is decided later, with that backend.

@Injectable()
export class AgentConfigService {
  constructor(
    @InjectRepository(AgentConfigEntity)
    private readonly agentConfigRepository: Repository<AgentConfigEntity>,
    private readonly agentConfigHistoryService: AgentConfigHistoryService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toAgentConfig(
    entity: AgentConfigEntity,
    options?: { includeCredentials?: boolean },
  ): AgentConfig {
    const domainObject: AgentConfig = {
      id: entity.id,
      organizationId: entity.organizationId,
      createdByUserId: entity.createdByUserId,
      provider: entity.provider,
      name: entity.name,
      model: entity.model,
      baseUrl: entity.baseUrl,
      prompt: entity.prompt,
      maxSteps: entity.maxSteps,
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
        agentConfigLogs.validationFailed.replace({ provider, error: reason }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw new AgentConfigValidationFailedError(reason);
    }
  }

  async createOne(values: AgentConfigCreateOneInput): Promise<AgentConfig> {
    const context = {
      module: 'AgentConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
      provider: values.provider,
    };

    this.logger.logWithContext(
      agentConfigLogs.createOneStarting.replace({
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    // Only into an organization where the caller holds the create grant,
    // checked before the provider is called
    await assertWrite(
      this.agentConfigRepository.manager,
      agentConfigRecipe,
      'createOne',
      values.caller,
      { organizationId: values.organizationId },
    );

    // Reconstruct the objects buildChatModel() expects from the flat inputs
    // (build-chat-model.ts keeps its credentials/config signature).
    const credentials = { apiKey: values.apiKey };
    const config = { model: values.model, baseUrl: values.baseUrl };

    await this.validate(values.provider, credentials, config, context);

    const entity = this.agentConfigRepository.create({
      organizationId: values.organizationId,
      createdByUserId: actingUserId(values.caller),
      provider: values.provider,
      name: values.name || null,
      model: values.model,
      baseUrl: values.baseUrl ?? null,
      apiKey: values.apiKey ?? null,
      prompt: values.prompt || null,
      // undefined lets the column default (10) apply
      ...(values.maxSteps !== undefined ? { maxSteps: values.maxSteps } : {}),
    });

    let saved: AgentConfigEntity;
    try {
      saved = await this.agentConfigRepository.save(entity);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new OrganizationNotFoundError(values.organizationId);
      }
      throw error;
    }

    const agentConfig = this.toAgentConfig(saved);

    // Snapshot the newly-created config into agent_config_history. The
    // history service swallows its own failures so this never breaks create.
    await this.agentConfigHistoryService.recordSnapshot(
      agentConfig,
      actingUserId(values.caller),
    );

    this.logger.logWithContext(
      agentConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
        provider: values.provider,
      }),
      context,
    );

    return agentConfig;
  }

  async readMany(
    values: AgentConfigReadManyInput,
  ): Promise<{ total: number; results: AgentConfig[] }> {
    const context = {
      module: 'AgentConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      agentConfigLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb = this.agentConfigRepository.createQueryBuilder('agent_config');
    // Only configs in organizations where this caller holds the grant
    secure(qb, agentConfigRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('agent_config.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      agentConfigLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toAgentConfig(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<AgentConfig> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toAgentConfig(entity);
  }

  async updateOne(values: AgentConfigUpdateOneInput): Promise<AgentConfig> {
    const context = {
      module: 'AgentConfigService',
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

      // Reconstruct the objects buildChatModel() expects (Option A).
      await this.validate(
        provider,
        { apiKey: apiKey ?? undefined },
        { model, baseUrl: baseUrl ?? undefined },
        context,
      );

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

    if (values.maxSteps !== undefined && values.maxSteps !== null) {
      entity.maxSteps = values.maxSteps;
    }

    const saved = await this.agentConfigRepository.save(entity);

    const agentConfig = this.toAgentConfig(saved);

    // Snapshot the updated config into agent_config_history. The history
    // service swallows its own failures so this never breaks update.
    await this.agentConfigHistoryService.recordSnapshot(
      agentConfig,
      actingUserId(values.caller),
    );

    this.logger.logWithContext(
      agentConfigLogs.updateOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
      }),
      context,
    );

    return agentConfig;
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'deleteOne');

    await this.agentConfigRepository.remove(entity);

    this.logger.logWithContext(
      agentConfigLogs.deleteOneComplete.replace({
        id,
        userId: callerLabel(caller),
      }),
      {
        module: 'AgentConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId: callerLabel(caller),
      },
    );
  }

  /**
   * Internal-only: fetch a config with credentials included, ownership
   * checked, for the agent backend to build a LangChain adapter with. Never
   * exposed over the API - see toAgentConfig()'s redaction for the public
   * path (readOne()).
   */
  async readOneWithCredentialsForUser(
    caller: Caller,
    id: string,
  ): Promise<AgentConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toAgentConfig(entity, { includeCredentials: true });
  }

  /**
   * The config without its credentials, for showing which one a search
   * used. Reachable like readOneWithCredentialsForUser.
   */
  async readOneUsable(caller: Caller, id: string): Promise<AgentConfig> {
    const entity = await this.findUsable(caller, id);
    return this.toAgentConfig(entity);
  }

  // A config the caller can read, or one in their own settings, which
  // they can use without reading it (Trello 8rgMr2wW)
  private async findUsable(
    caller: Caller,
    id: string,
  ): Promise<AgentConfigEntity> {
    if (
      await isSettingConfig(
        this.agentConfigRepository.manager,
        caller,
        'agent',
        id,
      )
    ) {
      const entity = await this.agentConfigRepository.findOne({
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
  ): Promise<AgentConfigEntity> {
    const entity = await secure(
      this.agentConfigRepository
        .createQueryBuilder('agent_config')
        .where('agent_config.id = :id', { id }),
      agentConfigRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        agentConfigLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'AgentConfigService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new AgentConfigNotFoundError(id);
    }

    return entity;
  }
}
