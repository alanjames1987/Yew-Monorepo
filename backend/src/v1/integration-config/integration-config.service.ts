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
  userId: string;
  integrationDomain: string;
  credentials: Record<string, any>;
}

export interface IntegrationConfigUpdateOneInput {
  userId: string;
  id: string;
  credentials?: Record<string, any>;
}

export interface IntegrationConfigReadManyInput extends BaseReadManyInput {
  userId: string;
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
    const context = {
      module: 'IntegrationConfigService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
      integrationDomain: values.integrationDomain,
    };

    this.logger.logWithContext(
      integrationConfigLogs.createOneStarting.replace({
        userId: values.userId,
        integrationDomain: values.integrationDomain,
      }),
      context,
    );

    // (userId, integrationDomain) is unique - reject rather than let the DB
    // throw, so the caller gets a clean 409 and knows to update instead.
    const existing = await this.integrationConfigRepository.findOne({
      where: {
        userId: values.userId,
        integrationDomain: values.integrationDomain,
      },
    });
    if (existing) {
      this.logger.logWithContext(
        integrationConfigLogs.createOneAlreadyExists.replace({
          userId: values.userId,
          integrationDomain: values.integrationDomain,
        }),
        context,
      );
      throw new IntegrationConfigAlreadyExistsError(values.integrationDomain);
    }

    const entity = this.integrationConfigRepository.create({
      userId: values.userId,
      integrationDomain: values.integrationDomain,
      credentials: values.credentials || {},
    });

    const saved = await this.integrationConfigRepository.save(entity);

    this.logger.logWithContext(
      integrationConfigLogs.createOneComplete.replace({
        id: saved.id,
        userId: values.userId,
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
      userId: values.userId,
    };

    this.logger.logWithContext(
      integrationConfigLogs.readManyStarting.replace({
        userId: values.userId,
      }),
      context,
    );

    const qb =
      this.integrationConfigRepository.createQueryBuilder('integration_config');
    qb.where('integration_config.user_id = :userId', { userId: values.userId });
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

  async readOne(userId: string, id: string): Promise<IntegrationConfig> {
    const entity = await this.findOwned(userId, id);
    return this.toIntegrationConfig(entity);
  }

  async updateOne(
    values: IntegrationConfigUpdateOneInput,
  ): Promise<IntegrationConfig> {
    const context = {
      module: 'IntegrationConfigService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    const entity = await this.findOwned(values.userId, values.id);

    if (values.credentials !== undefined) {
      entity.credentials = values.credentials || {};
    }

    const saved = await this.integrationConfigRepository.save(entity);

    this.logger.logWithContext(
      integrationConfigLogs.updateOneComplete.replace({
        id: saved.id,
        userId: values.userId,
      }),
      context,
    );

    return this.toIntegrationConfig(saved);
  }

  async deleteOne(userId: string, id: string): Promise<void> {
    const entity = await this.findOwned(userId, id);

    await this.integrationConfigRepository.remove(entity);

    this.logger.logWithContext(
      integrationConfigLogs.deleteOneComplete.replace({ id, userId }),
      {
        module: 'IntegrationConfigService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId,
      },
    );
  }

  /**
   * Black-box accessor for runtime injection (PollingProcessor builds the
   * plugin's `__integrationConfig` bag from this). Returns the stored config
   * bag for an integration type for a user, or {} when the user hasn't
   * configured it. The data source behind this call is deliberately opaque to
   * the caller - a caching layer (TTL, invalidate-on-write, etc.) can be added
   * here later and no call site changes. Looked up fresh on every call by
   * design; the caller must never snapshot it.
   */
  async getCredentialsForInjection(
    userId: string,
    integrationDomain: string,
  ): Promise<Record<string, any>> {
    const entity = await this.integrationConfigRepository.findOne({
      where: { userId, integrationDomain },
    });
    return entity?.credentials || {};
  }

  private async findOwned(
    userId: string,
    id: string,
  ): Promise<IntegrationConfigEntity> {
    const entity = await this.integrationConfigRepository.findOne({
      where: { id, userId },
    });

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
