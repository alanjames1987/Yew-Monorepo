import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import {
  UserIntegrationEntity,
  UserIntegrationStatus,
  UserIntegrationSyncStatus,
} from './entities/user-integration.entity';

import {
  UserIntegrationNotFoundError,
  UserIntegrationAlreadyExistsError,
} from './user-integration.error';

// Domain Types

export interface UserIntegration {
  id: string;
  userId: string;
  integrationId: string;
  integrationDomain: string;
  credentials?: Record<string, any>; // Optional, only included when needed by polling system
  config: Record<string, any>;
  meta: Record<string, any>;
  status: UserIntegrationStatus;
  lastSyncAt: Date | null;
  nextSyncAt: Date | null;
  syncState: Record<string, any>;
  syncStatus: UserIntegrationSyncStatus;
  pollIntervalMinutes: number;
  createdAt: Date;
  updatedAt: Date;
}

// inputs

export interface UserIntegrationCreateOneInput {
  user?: any;
  userId: string;
  integrationId: string;
  integrationDomain: string;
  credentials: Record<string, any>;
  config?: Record<string, any>;
  meta?: Record<string, any>;
  status?: UserIntegrationStatus;
}

export interface UserIntegrationReadManyInput extends BaseReadManyInput {
  user?: any;
  userId?: string;
  integrationId?: string;
  status?: UserIntegrationStatus;
  syncStatus?: UserIntegrationSyncStatus;
  nextSyncAtLte?: Date; // Find integrations due for sync (nextSyncAt <= this date)
  includeCredentials?: boolean;
}

export interface UserIntegrationReadOneInput {
  user?: any;
  id: string;
}

export interface UserIntegrationUpdateOneInput {
  user?: any;
  id: string;
  integrationDomain?: string;
  credentials?: Record<string, any>;
  config?: Record<string, any>;
  meta?: Record<string, any>;
  status?: UserIntegrationStatus;
  lastSyncAt?: Date | null;
  nextSyncAt?: Date | null;
  syncState?: Record<string, any>;
  syncStatus?: UserIntegrationSyncStatus;
  pollIntervalMinutes?: number;
}

export interface UserIntegrationDeleteOneInput {
  user?: any;
  id: string;
}

// outputs

export interface UserIntegrationReadManyOutput {
  total: number;
  results: UserIntegration[];
}

// Service

@Injectable()
export class UserIntegrationService {
  constructor(
    @InjectRepository(UserIntegrationEntity)
    private readonly userIntegrationRepository: Repository<UserIntegrationEntity>,
  ) {}

  /**
   * Convert UserIntegrationEntity to UserIntegration domain object
   * Excludes sensitive credentials from the returned object
   * @param entity - The user integration entity from database
   * @returns Plain user integration object matching UserIntegration interface
   */
  private toUserIntegration(
    entity: UserIntegrationEntity,
    options?: { includeCredentials?: boolean },
  ): UserIntegration {
    const domainObject: UserIntegration = {
      id: entity.id,
      userId: entity.userId,
      integrationId: entity.integrationId,
      integrationDomain: entity.integrationDomain,
      config: entity.config,
      meta: entity.meta,
      status: entity.status,
      lastSyncAt: entity.lastSyncAt,
      nextSyncAt: entity.nextSyncAt,
      syncState: entity.syncState,
      syncStatus: entity.syncStatus,
      pollIntervalMinutes: entity.pollIntervalMinutes,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.credentials = entity.credentials;
    }

    return domainObject;
  }

  /**
   * Create a new user integration
   * @param values - Input parameters including userId, integrationId, credentials, etc.
   * @returns The created user integration domain object
   * @throws {UserIntegrationAlreadyExistsError} When a user integration for this user and integration already exists
   */
  async createOne(
    values: UserIntegrationCreateOneInput,
  ): Promise<UserIntegration> {
    // Check if user integration already exists
    const existingUserIntegration =
      await this.userIntegrationRepository.findOne({
        where: {
          userId: values.userId,
          integrationId: values.integrationId,
        },
      });

    if (existingUserIntegration) {
      throw new UserIntegrationAlreadyExistsError(
        values.userId,
        values.integrationId,
      );
    }

    const userIntegration = this.userIntegrationRepository.create({
      userId: values.userId,
      integrationId: values.integrationId,
      integrationDomain: values.integrationDomain,
      credentials: values.credentials,
      config: values.config || {},
      meta: values.meta || {},
      status: values.status || UserIntegrationStatus.PENDING,
    });

    const savedUserIntegration =
      await this.userIntegrationRepository.save(userIntegration);
    return this.toUserIntegration(savedUserIntegration);
  }

  /**
   * Read multiple user integrations with optional filtering and pagination
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of user integration domain objects
   */
  async readMany(
    values: UserIntegrationReadManyInput,
  ): Promise<UserIntegrationReadManyOutput> {
    const queryBuilder =
      this.userIntegrationRepository.createQueryBuilder('user_integration');

    applyBaseReadManyFilters(queryBuilder, values);

    if (values.userId) {
      queryBuilder.andWhere('user_integration.userId = :userId', {
        userId: values.userId,
      });
    }

    if (values.integrationId) {
      queryBuilder.andWhere('user_integration.integrationId = :integrationId', {
        integrationId: values.integrationId,
      });
    }

    if (values.status) {
      queryBuilder.andWhere('user_integration.status = :status', {
        status: values.status,
      });
    }

    if (values.syncStatus) {
      queryBuilder.andWhere('user_integration.syncStatus = :syncStatus', {
        syncStatus: values.syncStatus,
      });
    }

    if (values.nextSyncAtLte) {
      queryBuilder.andWhere(
        '(user_integration.nextSyncAt IS NULL OR user_integration.nextSyncAt <= :nextSyncAtLte)',
        {
          nextSyncAtLte: values.nextSyncAtLte,
        },
      );
    }

    const total = await queryBuilder.getCount();

    if (values.sortKey && values.sortValue) {
      const order = values.sortValue === 'asc' ? 'ASC' : 'DESC';
      queryBuilder.orderBy(`user_integration.${values.sortKey}`, order);
    } else {
      queryBuilder.orderBy('user_integration.createdAt', 'DESC');
    }

    if (values.skip) {
      queryBuilder.skip(values.skip);
    }
    if (values.limit) {
      queryBuilder.take(values.limit);
    }

    const entities = await queryBuilder.getMany();
    const results = entities.map((entity) =>
      this.toUserIntegration(entity, {
        includeCredentials: values.includeCredentials,
      }),
    );

    return {
      total,
      results,
    };
  }

  /**
   * Read a single user integration by ID
   * @param values - Input containing the user integration identifier
   * @returns The user integration domain object
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async readOne(values: UserIntegrationReadOneInput): Promise<UserIntegration> {
    const entity = await this.userIntegrationRepository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      throw new UserIntegrationNotFoundError(values.id);
    }

    return this.toUserIntegration(entity);
  }

  /**
   * Update a user integration by ID
   * @param values - Input containing the user integration ID and update fields
   * @returns The updated user integration domain object
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async updateOne(
    values: UserIntegrationUpdateOneInput,
  ): Promise<UserIntegration> {
    const entity = await this.userIntegrationRepository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      throw new UserIntegrationNotFoundError(values.id);
    }

    if (values.integrationDomain !== undefined) {
      entity.integrationDomain = values.integrationDomain;
    }

    if (values.credentials !== undefined) {
      entity.credentials = values.credentials;
    }

    if (values.config !== undefined) {
      entity.config = values.config;
    }

    if (values.meta !== undefined) {
      entity.meta = values.meta;
    }

    if (values.status !== undefined) {
      entity.status = values.status;
    }

    if (values.lastSyncAt !== undefined) {
      entity.lastSyncAt = values.lastSyncAt;
    }

    if (values.nextSyncAt !== undefined) {
      entity.nextSyncAt = values.nextSyncAt;
    }

    if (values.syncState !== undefined) {
      entity.syncState = values.syncState;
    }

    if (values.syncStatus !== undefined) {
      entity.syncStatus = values.syncStatus;
    }

    if (values.pollIntervalMinutes !== undefined) {
      entity.pollIntervalMinutes = values.pollIntervalMinutes;
    }

    const savedUserIntegration =
      await this.userIntegrationRepository.save(entity);
    return this.toUserIntegration(savedUserIntegration);
  }

  /**
   * Soft delete a user integration by ID
   * @param values - Input containing the user integration identifier
   * @returns void
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async deleteOne(values: UserIntegrationDeleteOneInput): Promise<void> {
    const entity = await this.userIntegrationRepository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      throw new UserIntegrationNotFoundError(values.id);
    }

    await this.userIntegrationRepository.softRemove(entity);
  }
}
