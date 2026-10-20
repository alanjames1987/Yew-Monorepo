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

import {
  AgentConfigNotFoundError,
  AgentConfigValidationFailedError,
} from './agent-config.error';

import { agentConfigLogs } from './agent-config.log';

// Domain types

export interface AgentConfig {
  id: string;
  userId: string;
  provider: string;
  name: string | null;
  credentials?: Record<string, any>;
  config: Record<string, any>;
  prompt: string | null;
  maxSteps: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentConfigCreateOneInput {
  userId: string;
  provider: string;
  credentials?: Record<string, any>;
  config: Record<string, any>;
  name?: string;
  prompt?: string;
  maxSteps?: number;
}

export interface AgentConfigUpdateOneInput {
  userId: string;
  id: string;
  provider?: string;
  credentials?: Record<string, any>;
  config?: Record<string, any>;
  name?: string | null;
  prompt?: string | null;
  maxSteps?: number;
}

export interface AgentConfigReadManyInput extends BaseReadManyInput {
  userId: string;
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
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toAgentConfig(
    entity: AgentConfigEntity,
    options?: { includeCredentials?: boolean },
  ): AgentConfig {
    const domainObject: AgentConfig = {
      id: entity.id,
      userId: entity.userId,
      provider: entity.provider,
      name: entity.name,
      config: entity.config,
      prompt: entity.prompt,
      maxSteps: entity.maxSteps,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.credentials = entity.credentials;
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
      userId: values.userId,
      provider: values.provider,
    };

    this.logger.logWithContext(
      agentConfigLogs.createOneStarting.replace({
        userId: values.userId,
        provider: values.provider,
      }),
      context,
    );

    const credentials = values.credentials || {};
    const config = values.config || {};

    await this.validate(values.provider, credentials, config, context);

    const entity = this.agentConfigRepository.create({
      userId: values.userId,
      provider: values.provider,
      name: values.name || null,
      credentials,
      config,
      prompt: values.prompt || null,
      // undefined lets the column default (10) apply
      ...(values.maxSteps !== undefined ? { maxSteps: values.maxSteps } : {}),
    });

    const saved = await this.agentConfigRepository.save(entity);

    this.logger.logWithContext(
      agentConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: values.userId,
        provider: values.provider,
      }),
      context,
    );

    return this.toAgentConfig(saved);
  }

  async readMany(
    values: AgentConfigReadManyInput,
  ): Promise<{ total: number; results: AgentConfig[] }> {
    const context = {
      module: 'AgentConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      agentConfigLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb = this.agentConfigRepository.createQueryBuilder('agent_config');
    qb.where('agent_config.user_id = :userId', { userId: values.userId });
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

  async readOne(userId: string, id: string): Promise<AgentConfig> {
    const entity = await this.findOwned(userId, id);
    return this.toAgentConfig(entity);
  }

  async updateOne(values: AgentConfigUpdateOneInput): Promise<AgentConfig> {
    const context = {
      module: 'AgentConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    const entity = await this.findOwned(values.userId, values.id);

    // Only re-validate when something the adapter is built from changed
    if (
      values.provider !== undefined ||
      values.credentials !== undefined ||
      values.config !== undefined
    ) {
      const provider = values.provider ?? entity.provider;
      const credentials = values.credentials ?? entity.credentials;
      const config = values.config ?? entity.config;

      await this.validate(provider, credentials, config, context);

      entity.provider = provider;
      entity.credentials = credentials;
      entity.config = config;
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

    this.logger.logWithContext(
      agentConfigLogs.updateOneComplete.replace({
        id: saved.id,
        userId: values.userId,
      }),
      context,
    );

    return this.toAgentConfig(saved);
  }

  async deleteOne(userId: string, id: string): Promise<void> {
    const entity = await this.findOwned(userId, id);

    await this.agentConfigRepository.remove(entity);

    this.logger.logWithContext(
      agentConfigLogs.deleteOneComplete.replace({ id, userId }),
      {
        module: 'AgentConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId,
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
    userId: string,
    id: string,
  ): Promise<AgentConfig> {
    const entity = await this.findOwned(userId, id);
    return this.toAgentConfig(entity, { includeCredentials: true });
  }

  private async findOwned(
    userId: string,
    id: string,
  ): Promise<AgentConfigEntity> {
    const entity = await this.agentConfigRepository.findOne({
      where: { id, userId },
    });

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
