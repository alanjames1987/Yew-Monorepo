import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  UserIntegrationEntity,
  UserIntegrationStatus,
  UserIntegrationSyncStatus,
} from './entities/user-integration.entity';

import {
  UserIntegrationNotFoundError,
  UserIntegrationAlreadyExistsError,
} from './user-integration.error';

import { userIntegrationLogs } from './user-integration.log';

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
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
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
    const context = {
      module: 'UserIntegrationService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
      integrationId: values.integrationId,
    };

    this.logger.logWithContext(
      userIntegrationLogs.createOneStarting.replace({
        userId: values.userId,
        integrationId: values.integrationId,
      }),
      context,
    );

    try {
      // Check if user integration already exists
      const existingUserIntegration =
        await this.userIntegrationRepository.findOne({
          where: {
            userId: values.userId,
            integrationId: values.integrationId,
          },
        });

      if (existingUserIntegration) {
        this.logger.errorWithContext(
          userIntegrationLogs.createOneAlreadyExistsError.replace({
            userId: values.userId,
            integrationId: values.integrationId,
          }),
          '',
          context,
        );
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

      this.logger.logWithContext(
        userIntegrationLogs.createOneComplete.replace({
          id: savedUserIntegration.id,
          userId: values.userId,
          integrationId: values.integrationId,
        }),
        { ...context, id: savedUserIntegration.id },
      );

      return this.toUserIntegration(savedUserIntegration);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserIntegrationAlreadyExistsError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.createOneUnexpectedError.replace({
            userId: values.userId,
            integrationId: values.integrationId,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Read multiple user integrations with optional filtering and pagination
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of user integration domain objects
   */
  async readMany(
    values: UserIntegrationReadManyInput,
  ): Promise<UserIntegrationReadManyOutput> {
    const context = {
      module: 'UserIntegrationService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(userIntegrationLogs.readManyStarting, context);

    try {
      const queryBuilder =
        this.userIntegrationRepository.createQueryBuilder('user_integration');

      applyBaseReadManyFilters(queryBuilder, values);

      if (values.userId) {
        queryBuilder.andWhere('user_integration.userId = :userId', {
          userId: values.userId,
        });
      }

      if (values.integrationId) {
        queryBuilder.andWhere(
          'user_integration.integrationId = :integrationId',
          {
            integrationId: values.integrationId,
          },
        );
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

      this.logger.logWithContext(
        userIntegrationLogs.readManyComplete.replace({
          total: total.toString(),
          returned: results.length.toString(),
        }),
        { ...context, total, returned: results.length },
      );

      return {
        total,
        results,
      };
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationLogs.readManyUnexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Read a single user integration by ID
   * @param values - Input containing the user integration identifier
   * @returns The user integration domain object
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async readOne(values: UserIntegrationReadOneInput): Promise<UserIntegration> {
    const context = {
      module: 'UserIntegrationService',
      method: 'readOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationLogs.readOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      const entity = await this.userIntegrationRepository.findOne({
        where: { id: values.id },
      });

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationLogs.readOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserIntegrationNotFoundError(values.id);
      }

      this.logger.logWithContext(
        userIntegrationLogs.readOneComplete.replace({
          id: values.id,
          userId: entity.userId,
          integrationId: entity.integrationId,
        }),
        {
          ...context,
          userId: entity.userId,
          integrationId: entity.integrationId,
        },
      );

      return this.toUserIntegration(entity);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserIntegrationNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.readOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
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
    const context = {
      module: 'UserIntegrationService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationLogs.updateOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      const entity = await this.userIntegrationRepository.findOne({
        where: { id: values.id },
      });

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationLogs.updateOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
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

      this.logger.logWithContext(
        userIntegrationLogs.updateOneComplete.replace({
          id: values.id,
          userId: entity.userId,
          integrationId: entity.integrationId,
        }),
        {
          ...context,
          userId: entity.userId,
          integrationId: entity.integrationId,
        },
      );

      return this.toUserIntegration(savedUserIntegration);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserIntegrationNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.updateOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Soft delete a user integration by ID
   * @param values - Input containing the user integration identifier
   * @returns void
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async deleteOne(values: UserIntegrationDeleteOneInput): Promise<void> {
    const context = {
      module: 'UserIntegrationService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationLogs.deleteOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      const entity = await this.userIntegrationRepository.findOne({
        where: { id: values.id },
      });

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationLogs.deleteOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserIntegrationNotFoundError(values.id);
      }

      await this.userIntegrationRepository.softRemove(entity);

      this.logger.logWithContext(
        userIntegrationLogs.deleteOneComplete.replace({ id: values.id }),
        context,
      );
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserIntegrationNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.deleteOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }
}
