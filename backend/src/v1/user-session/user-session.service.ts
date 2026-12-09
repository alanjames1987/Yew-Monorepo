import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { SessionService } from '../../common/session/session.service';
import { UserEntity } from '../user/entities/user.entity';
import { UserSessionEntity } from './entities/user-session.entity';
import {
  InvalidCredentialsError,
  SessionNotFoundError,
} from './user-session.error';

import { userSessionLogs } from './user-session.log';
import { Caller, callerLabel } from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
import { userSessionRecipe } from './user-session.permission';

// Domain Types

export interface UserSession {
  id: string;
  sessionId: string;
  userId: string;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

// Inputs

export interface UserSessionCreateInput {
  email: string;
  password: string;
  sessionId: string;
  ipAddress?: string;
  userAgent?: string;
  expiresAt: Date;
}

export interface UserSessionReadManyInput extends BaseReadManyInput {
  // Only this person's
  userId?: string;
  caller: Caller;
}

export interface UserSessionReadOneInput {
  caller: Caller;
  sessionId: string;
}

export interface UserSessionDeleteOneInput {
  caller: Caller;
  sessionId: string;
}

// Outputs

export interface UserSessionReadManyOutput {
  total: number;
  results: UserSession[];
}

// Service

@Injectable()
export class UserSessionService {
  constructor(
    @InjectRepository(UserSessionEntity)
    private readonly sessionRepository: Repository<UserSessionEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly sessionService: SessionService,
  ) {}

  /**
   * Convert UserSessionEntity to UserSession domain object
   *
   * @param entity - The database entity to convert
   * @returns The domain object representation of the session
   */
  private toUserSession(entity: UserSessionEntity): UserSession {
    return {
      id: entity.id,
      sessionId: entity.sessionId,
      userId: entity.userId,
      ipAddress: entity.ipAddress,
      userAgent: entity.userAgent,
      expiresAt: entity.expiresAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  /**
   * Create a new session (login)
   *
   * Authenticates the user with email and password, then creates a new session
   * record in the database. This is the login endpoint.
   *
   * @param values - The session creation input containing credentials and session metadata
   * @param values.email - The user's email address
   * @param values.password - The user's plain text password (will be verified with Argon2)
   * @param values.sessionId - The session ID from express-session
   * @param values.ipAddress - The IP address of the client (optional)
   * @param values.userAgent - The user agent string of the client (optional)
   * @param values.expiresAt - When the session should expire
   * @returns The created session object
   * @throws {InvalidCredentialsError} When email or password is incorrect
   */
  async createOne(values: UserSessionCreateInput): Promise<UserSession> {
    const context = {
      module: 'UserSessionService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      email: values.email,
    };

    this.logger.logWithContext(
      userSessionLogs.createOneStarting.replace({ email: values.email }),
      context,
    );

    try {
      const user = await this.userRepository
        .createQueryBuilder('user')
        .where('user.email = :email', { email: values.email })
        .addSelect('user.password')
        .getOne();

      if (!user) {
        this.logger.errorWithContext(
          userSessionLogs.createOneInvalidCredentialsError.replace({
            email: values.email,
          }),
          '',
          context,
        );
        throw new InvalidCredentialsError();
      }

      const isValid = await user.verifyPassword(values.password);

      if (!isValid) {
        this.logger.errorWithContext(
          userSessionLogs.createOneInvalidCredentialsError.replace({
            email: values.email,
          }),
          '',
          context,
        );
        throw new InvalidCredentialsError();
      }

      // sessionId is unique (same browser session reusing req.session.id,
      // e.g. an already-logged-in user hitting login again) - load the
      // existing row and update it rather than inserting a duplicate.
      // Saving a loaded entity (vs. a freshly create()'d one) makes this a
      // real UPDATE, so TypeORM's @CreateDateColumn leaves createdAt alone
      // while @UpdateDateColumn still refreshes updatedAt.
      let session = await this.sessionRepository.findOne({
        where: { sessionId: values.sessionId },
      });

      if (session) {
        session.userId = user.id;
        session.ipAddress = values.ipAddress;
        session.userAgent = values.userAgent;
        session.expiresAt = values.expiresAt;
      } else {
        session = this.sessionRepository.create({
          sessionId: values.sessionId,
          userId: user.id,
          ipAddress: values.ipAddress,
          userAgent: values.userAgent,
          expiresAt: values.expiresAt,
        });
      }

      const saved = await this.sessionRepository.save(session);

      this.logger.logWithContext(
        userSessionLogs.createOneComplete.replace({
          sessionId: saved.sessionId,
          userId: user.id,
        }),
        { ...context, sessionId: saved.sessionId, userId: user.id },
      );

      return this.toUserSession(saved);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof InvalidCredentialsError)) {
        this.logger.errorWithContext(
          userSessionLogs.createOneUnexpectedError.replace({
            email: values.email,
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
   * Read one specific session for a user
   *
   * Retrieves a single session by sessionId, ensuring it belongs to the specified user.
   * Used to display session details in the user's session management UI.
   *
   * @param values - The session lookup criteria
   * @param values.userId - The user ID who owns the session
   * @param values.sessionId - The session ID to retrieve
   * @returns The session object
   * @throws {SessionNotFoundError} When the session doesn't exist or doesn't belong to the user
   */
  async readOne(values: UserSessionReadOneInput): Promise<UserSession> {
    const context = {
      module: 'UserSessionService',
      method: 'readOne',
      ...this.contextService.getLoggingContext(),
      sessionId: values.sessionId,
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      userSessionLogs.readOneStarting.replace({
        sessionId: values.sessionId,
        userId: callerLabel(values.caller),
      }),
      context,
    );

    try {
      // Only a session this caller's grants reach is found
      const entity = await secure(
        this.sessionRepository
          .createQueryBuilder('session')
          .where('session.sessionId = :sessionId', {
            sessionId: values.sessionId,
          }),
        userSessionRecipe,
        'readOne',
        values.caller,
      ).getOne();

      if (!entity) {
        this.logger.errorWithContext(
          userSessionLogs.readOneNotFoundError.replace({
            sessionId: values.sessionId,
            userId: callerLabel(values.caller),
          }),
          '',
          context,
        );
        throw new SessionNotFoundError();
      }

      this.logger.logWithContext(
        userSessionLogs.readOneComplete.replace({
          sessionId: values.sessionId,
          userId: callerLabel(values.caller),
        }),
        context,
      );

      return this.toUserSession(entity);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof SessionNotFoundError)) {
        this.logger.errorWithContext(
          userSessionLogs.readOneUnexpectedError.replace({
            sessionId: values.sessionId,
            userId: callerLabel(values.caller),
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
   * Read all sessions for a user with pagination
   *
   * Retrieves all active (non-expired) sessions for a user with support for pagination,
   * sorting, and filtering. Only returns sessions where expiresAt is in the future.
   * Defaults to sorting by createdAt DESC (newest first).
   *
   * @param values - The query parameters
   * @param values.userId - The user ID to filter sessions by
   * @param values.skip - Number of records to skip (for pagination)
   * @param values.limit - Maximum number of records to return
   * @param values.sortKey - Field name to sort by (e.g., 'createdAt', 'expiresAt')
   * @param values.sortValue - Sort direction ('asc' or 'desc')
   * @returns Object containing total count and array of session results
   */
  async readMany(
    values: UserSessionReadManyInput,
  ): Promise<UserSessionReadManyOutput> {
    const context = {
      module: 'UserSessionService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      userSessionLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    try {
      const queryBuilder = this.sessionRepository.createQueryBuilder('session');

      // Apply base filters (skip, limit, sortKey, sortValue, date filters)
      applyBaseReadManyFilters(queryBuilder, values);

      // Only sessions this caller's grants reach
      secure(queryBuilder, userSessionRecipe, 'readMany', values.caller);
      // Only this person's, when asked
      if (values.userId) {
        queryBuilder.andWhere('session.userId = :onlyUserId', {
          onlyUserId: values.userId,
        });
      }

      // Only show non-expired sessions
      queryBuilder.andWhere('session.expiresAt > :now', { now: new Date() });

      // Get total count before pagination
      const total = await queryBuilder.getCount();

      // Apply sorting
      if (values.sortKey && values.sortValue) {
        const order = values.sortValue === 'asc' ? 'ASC' : 'DESC';
        queryBuilder.orderBy(`session.${values.sortKey}`, order);
      } else {
        queryBuilder.orderBy('session.createdAt', 'DESC');
      }

      // Apply pagination
      if (values.skip) {
        queryBuilder.skip(values.skip);
      }
      if (values.limit) {
        queryBuilder.take(values.limit);
      }

      const entities = await queryBuilder.getMany();
      const results = entities.map((e) => {
        return this.toUserSession(e);
      });

      this.logger.logWithContext(
        userSessionLogs.readManyComplete.replace({
          userId: callerLabel(values.caller),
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
        userSessionLogs.readManyUnexpectedError.replace({
          userId: callerLabel(values.caller),
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Delete a specific session
   *
   * Removes a session from the database by sessionId. This is used for logout
   * functionality (both current session and remote session deletion).
   * Note: This does not verify user ownership - the controller should verify
   * the session belongs to the user before calling this method.
   *
   * @param values - The deletion criteria
   * @param values.sessionId - The session ID to delete
   * @returns Promise that resolves when deletion is complete
   */
  async deleteOne(values: UserSessionDeleteOneInput): Promise<void> {
    const context = {
      module: 'UserSessionService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      sessionId: values.sessionId,
    };

    this.logger.logWithContext(
      userSessionLogs.deleteOneStarting.replace({
        sessionId: values.sessionId,
      }),
      context,
    );

    // Only a session this caller's grants reach can be deleted
    const entity = await secure(
      this.sessionRepository
        .createQueryBuilder('session')
        .where('session.sessionId = :sessionId', {
          sessionId: values.sessionId,
        }),
      userSessionRecipe,
      'deleteOne',
      values.caller,
    ).getOne();
    if (!entity) {
      throw new SessionNotFoundError();
    }

    try {
      // The stored session first: once it's gone the cookie is logged out,
      // even if removing the lookup row then fails.
      await this.sessionService.deleteOne(values.sessionId);

      await this.sessionRepository.delete({
        sessionId: values.sessionId,
      });

      this.logger.logWithContext(
        userSessionLogs.deleteOneComplete.replace({
          sessionId: values.sessionId,
        }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        userSessionLogs.deleteOneUnexpectedError.replace({
          sessionId: values.sessionId,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }
}
