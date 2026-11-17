import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { ApiKeyEntity } from './entities/api-key.entity';

import { ApiKeyNotFoundError } from './api-key.error';

import { apiKeyLogs } from './api-key.log';

import { hashApiKey } from './api-key.hash';

// Domain types

export interface ApiKey {
  id: string;
  userId: string;
  name: string | null;
  // Masked form, safe to return on every read - e.g.
  // `########-####-####-####-fa68b1952fbe`.
  maskedKey: string;
  createdAt: Date;
  updatedAt: Date;
  // The full raw key. Present ONLY on the object returned by createOne, never
  // on a read - it is impossible to recover after creation (only its hash is
  // stored).
  key?: string;
}

export interface ApiKeyCreateOneInput {
  userId: string;
  name?: string | null;
}

export interface ApiKeyUpdateOneInput {
  userId: string;
  id: string;
  // Only the name is mutable.
  name?: string | null;
}

export interface ApiKeyReadManyInput extends BaseReadManyInput {
  userId: string;
}

@Injectable()
export class ApiKeyService {
  constructor(
    @InjectRepository(ApiKeyEntity)
    private readonly apiKeyRepository: Repository<ApiKeyEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toApiKey(
    entity: ApiKeyEntity,
    options?: { rawKey?: string },
  ): ApiKey {
    const domainObject: ApiKey = {
      id: entity.id,
      userId: entity.userId,
      name: entity.name,
      maskedKey: `########-####-####-####-${entity.lastSegment}`,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.rawKey) {
      domainObject.key = options.rawKey;
    }

    return domainObject;
  }

  async createOne(values: ApiKeyCreateOneInput): Promise<ApiKey> {
    const context = {
      module: 'ApiKeyService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      apiKeyLogs.createOneStarting.replace({ userId: values.userId }),
      context,
    );

    // The raw key is a UUID - high entropy, shown to the user exactly once, and
    // never stored. We persist only its SHA-256 digest (for lookup) and its last
    // segment (for a masked display).
    const rawKey = randomUUID();
    const lastSegment = rawKey.split('-').pop() as string;

    const entity = this.apiKeyRepository.create({
      userId: values.userId,
      keyHash: hashApiKey(rawKey),
      lastSegment,
      name: values.name ?? null,
    });

    const saved = await this.apiKeyRepository.save(entity);

    this.logger.logWithContext(
      apiKeyLogs.createOneComplete.replace({
        id: saved.id,
        userId: values.userId,
      }),
      context,
    );

    return this.toApiKey(saved, { rawKey });
  }

  async readMany(
    values: ApiKeyReadManyInput,
  ): Promise<{ total: number; results: ApiKey[] }> {
    const context = {
      module: 'ApiKeyService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      apiKeyLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb = this.apiKeyRepository.createQueryBuilder('api_key');
    qb.where('api_key.user_id = :userId', { userId: values.userId });
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('api_key.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      apiKeyLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toApiKey(entity)),
    };
  }

  async readOne(userId: string, id: string): Promise<ApiKey> {
    const entity = await this.findOwned(userId, id);
    return this.toApiKey(entity);
  }

  async updateOne(values: ApiKeyUpdateOneInput): Promise<ApiKey> {
    const context = {
      module: 'ApiKeyService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    const entity = await this.findOwned(values.userId, values.id);

    if (values.name !== undefined) {
      entity.name = values.name;
    }

    const saved = await this.apiKeyRepository.save(entity);

    this.logger.logWithContext(
      apiKeyLogs.updateOneComplete.replace({
        id: saved.id,
        userId: values.userId,
      }),
      context,
    );

    return this.toApiKey(saved);
  }

  async deleteOne(userId: string, id: string): Promise<void> {
    const entity = await this.findOwned(userId, id);

    // Soft delete - the row (and its hash) is retained but excluded from every
    // read and from auth lookups, so a deleted key can never authenticate again.
    await this.apiKeyRepository.softRemove(entity);

    this.logger.logWithContext(
      apiKeyLogs.deleteOneComplete.replace({ id, userId }),
      {
        module: 'ApiKeyService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId,
      },
    );
  }

  private async findOwned(userId: string, id: string): Promise<ApiKeyEntity> {
    const entity = await this.apiKeyRepository.findOne({
      where: { id, userId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        apiKeyLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'ApiKeyService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new ApiKeyNotFoundError(id);
    }

    return entity;
  }
}
