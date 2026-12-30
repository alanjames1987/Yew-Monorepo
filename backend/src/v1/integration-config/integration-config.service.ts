import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { IntegrationConfigEntity } from './entities/integration-config.entity';

import {
  IntegrationConfigAlreadyExistsError,
  IntegrationConfigNotFoundError,
} from './integration-config.error';

import { integrationConfigLogs } from './integration-config.log';
import {
  Caller,
  actingUserId,
  callerLabel,
  organizationFor,
} from '../../common/permission/caller';
import { secure, assertWrite } from '../../common/permission/secure';
import { integrationConfigRecipe } from './integration-config.permission';

// Domain types

export interface IntegrationConfig {
  id: string;
  userId: string;
  integrationDomain: string;
  configured: boolean;
  // Write-only secret bag - only present on the credentials-included read.
  credentials?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface IntegrationConfigCreateOneInput {
  caller: Caller;
  integrationDomain: string;
  credentials: Record<string, any>;
}

export interface IntegrationConfigUpdateOneInput {
  caller: Caller;
  id: string;
  credentials?: Record<string, any>;
}

export interface IntegrationConfigReadManyInput extends BaseReadManyInput {
  caller: Caller;
  inIntegrationDomains?: string[];
  ninIntegrationDomains?: string[];
}

// Service
//
// Scoped to integration_config itself: create, list, get, update, delete, plus
// getCredentialsForInjection() - the single black-box accessor the polling
// runtime uses to resolve an integration type's config for a user. The data
// source behind that accessor is deliberately opaque to callers so a caching
// layer can be added here later without any call site changing.

@Injectable()
export class IntegrationConfigService {
  constructor(
    @InjectRepository(IntegrationConfigEntity)
    private readonly integrationConfigRepository: Repository<IntegrationConfigEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toIntegrationConfig(
    entity: IntegrationConfigEntity,
    options?: { includeCredentials?: boolean },
  ): IntegrationConfig {
    const credentials = entity.credentials || {};

    const domainObject: IntegrationConfig = {
      id: entity.id,
      userId: entity.userId,
      integrationDomain: entity.integrationDomain,
      configured: Object.keys(credentials).length > 0,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.credentials = credentials;
    }

    return domainObject;
  }

  async createOne(
    values: IntegrationConfigCreateOneInput,
  ): Promise<IntegrationConfig> {
    const userId = actingUserId(values.caller);
    // In the organization the request runs in (Trello ejNdM3Ei)
    const organizationId = organizationFor(values.caller);
    const context = {
      module: 'IntegrationConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: userId,
      integrationDomain: values.integrationDomain,
    };

    this.logger.logWithContext(
      integrationConfigLogs.createOneStarting.replace({
        userId: userId,
        integrationDomain: values.integrationDomain,
      }),
      context,
    );

    // Only for yourself: the config's owner is the caller
    await assertWrite(
      this.integrationConfigRepository.manager,
      integrationConfigRecipe,
      'createOne',
      values.caller,
      { userId, organizationId },
    );

    // (userId, organizationId, integrationDomain) is unique - reject rather
    // than let the DB throw, so the caller gets a clean 409 and knows to
    // update instead.
    const existing = await this.integrationConfigRepository.findOne({
      where: {
        userId: userId,
        organizationId,
        integrationDomain: values.integrationDomain,
      },
    });
    if (existing) {
      this.logger.logWithContext(
        integrationConfigLogs.createOneAlreadyExists.replace({
          userId: userId,
          integrationDomain: values.integrationDomain,
        }),
        context,
      );
      throw new IntegrationConfigAlreadyExistsError(values.integrationDomain);
    }

    const entity = this.integrationConfigRepository.create({
      userId: userId,
      organizationId,
      integrationDomain: values.integrationDomain,
      credentials: values.credentials || {},
    });

    const saved = await this.integrationConfigRepository.save(entity);

    this.logger.logWithContext(
      integrationConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: userId,
        integrationDomain: values.integrationDomain,
      }),
      context,
    );

    return this.toIntegrationConfig(saved);
  }

  async readMany(
    values: IntegrationConfigReadManyInput,
  ): Promise<{ total: number; results: IntegrationConfig[] }> {
    const context = {
      module: 'IntegrationConfigService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      integrationConfigLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb =
      this.integrationConfigRepository.createQueryBuilder('integration_config');
    // Only rows this caller's grants reach
    secure(qb, integrationConfigRecipe, 'readMany', values.caller);
    if (values.inIntegrationDomains?.length) {
      qb.andWhere(
        'integration_config.integration_domain IN (:...inIntegrationDomains)',
        { inIntegrationDomains: values.inIntegrationDomains },
      );
    }
    if (values.ninIntegrationDomains?.length) {
      qb.andWhere(
        'integration_config.integration_domain NOT IN (:...ninIntegrationDomains)',
        { ninIntegrationDomains: values.ninIntegrationDomains },
      );
    }
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('integration_config.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      integrationConfigLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toIntegrationConfig(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<IntegrationConfig> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toIntegrationConfig(entity);
  }

  async updateOne(
    values: IntegrationConfigUpdateOneInput,
  ): Promise<IntegrationConfig> {
    const context = {
      module: 'IntegrationConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    const entity = await this.findOwned(values.caller, values.id, 'updateOne');

    if (values.credentials !== undefined) {
      entity.credentials = values.credentials || {};
    }

    const saved = await this.integrationConfigRepository.save(entity);

    this.logger.logWithContext(
      integrationConfigLogs.updateOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
      }),
      context,
    );

    return this.toIntegrationConfig(saved);
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'deleteOne');

    await this.integrationConfigRepository.remove(entity);

    this.logger.logWithContext(
      integrationConfigLogs.deleteOneComplete.replace({
        id,
        userId: callerLabel(caller),
      }),
      {
        module: 'IntegrationConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId: callerLabel(caller),
      },
    );
  }

  /**
   * Black-box accessor for runtime injection (PollingProcessor builds the
   * plugin's `__integrationConfig` bag from this). Returns the stored config
   * bag for an integration type for a user in an organization, or {} when
   * they haven't configured it there. The data source behind this call is deliberately opaque to
   * the caller - a caching layer (TTL, invalidate-on-write, etc.) can be added
   * here later and no call site changes. Looked up fresh on every call by
   * design; the caller must never snapshot it.
   */
  async getCredentialsForInjection(
    userId: string,
    // Null only for a worker from before organizations were per request,
    // which gets the oldest config for the domain
    organizationId: string | null,
    integrationDomain: string,
  ): Promise<Record<string, any>> {
    const entity = await this.integrationConfigRepository.findOne({
      where: organizationId
        ? { userId, organizationId, integrationDomain }
        : { userId, integrationDomain },
      order: { createdAt: 'ASC' },
    });
    return entity?.credentials || {};
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // anyone else's is "not found"
  private async findOwned(
    caller: Caller,
    id: string,
    method: 'readOne' | 'updateOne' | 'deleteOne',
  ): Promise<IntegrationConfigEntity> {
    const entity = await secure(
      this.integrationConfigRepository
        .createQueryBuilder('integration_config')
        .where('integration_config.id = :id', { id }),
      integrationConfigRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        integrationConfigLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'IntegrationConfigService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new IntegrationConfigNotFoundError(id);
    }

    return entity;
  }
}
