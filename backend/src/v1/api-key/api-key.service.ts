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
import {
  Caller,
  actingUserId,
  callerLabel,
  organizationFor,
} from '../../common/permission/caller';
import { secure, assertWrite } from '../../common/permission/secure';
import { apiKeyRecipe } from './api-key.permission';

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
  caller: Caller;
  name?: string | null;
}

export interface ApiKeyUpdateOneInput {
  caller: Caller;
  id: string;
  // Only the name is mutable.
  name?: string | null;
}

export interface ApiKeyReadManyInput extends BaseReadManyInput {
  // Only this person's
  userId?: string;
  caller: Caller;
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
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      apiKeyLogs.createOneStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    // The raw key is a UUID - high entropy, shown to the user exactly once, and
    // never stored. We persist only its SHA-256 digest (for lookup) and its last
    // segment (for a masked display).
    // Only for yourself: the key's owner is the caller. A key only ever
    // works in the organization it's made in (Trello ejNdM3Ei).
    const userId = actingUserId(values.caller);
    const organizationId = organizationFor(values.caller);
    await assertWrite(
      this.apiKeyRepository.manager,
      apiKeyRecipe,
      'createOne',
      values.caller,
      { userId, organizationId },
    );

    const rawKey = randomUUID();
    const lastSegment = rawKey.split('-').pop() as string;

    const entity = this.apiKeyRepository.create({
      userId,
      organizationId,
      keyHash: hashApiKey(rawKey),
      lastSegment,
      name: values.name ?? null,
    });

    const saved = await this.apiKeyRepository.save(entity);

    this.logger.logWithContext(
      apiKeyLogs.createOneComplete.replace({
        id: saved.id,
        userId,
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
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      apiKeyLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb = this.apiKeyRepository.createQueryBuilder('api_key');
    // Only rows this caller's grants reach
    secure(qb, apiKeyRecipe, 'readMany', values.caller);
    // Only this person's, when asked
    if (values.userId) {
      qb.andWhere('api_key.userId = :onlyUserId', {
        onlyUserId: values.userId,
      });
    }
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

  async readOne(caller: Caller, id: string): Promise<ApiKey> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toApiKey(entity);
  }

  async updateOne(values: ApiKeyUpdateOneInput): Promise<ApiKey> {
    const context = {
      module: 'ApiKeyService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    const entity = await this.findOwned(values.caller, values.id, 'updateOne');

    if (values.name !== undefined) {
      entity.name = values.name;
    }

    const saved = await this.apiKeyRepository.save(entity);

    this.logger.logWithContext(
      apiKeyLogs.updateOneComplete.replace({
        id: saved.id,
        userId: callerLabel(values.caller),
      }),
      context,
    );

    return this.toApiKey(saved);
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'deleteOne');

    // Soft delete - the row (and its hash) is retained but excluded from every
    // read and from auth lookups, so a deleted key can never authenticate again.
    await this.apiKeyRepository.softRemove(entity);

    this.logger.logWithContext(
      apiKeyLogs.deleteOneComplete.replace({
        id,
        userId: callerLabel(caller),
      }),
      {
        module: 'ApiKeyService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
        userId: callerLabel(caller),
      },
    );
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // anyone else's is "not found"
  private async findOwned(
    caller: Caller,
    id: string,
    method: 'readOne' | 'updateOne' | 'deleteOne',
  ): Promise<ApiKeyEntity> {
    const entity = await secure(
      this.apiKeyRepository
        .createQueryBuilder('api_key')
        .where('api_key.id = :id', { id }),
      apiKeyRecipe,
      method,
      caller,
    ).getOne();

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
