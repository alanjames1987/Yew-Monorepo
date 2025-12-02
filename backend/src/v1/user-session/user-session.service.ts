import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { UserEntity } from '../user/entities/user.entity';
import { UserSessionEntity } from './entities/user-session.entity';
import {
  InvalidCredentialsError,
  SessionNotFoundError,
} from './user-session.error';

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
  userId: string;
}

export interface UserSessionReadOneInput {
  userId: string;
  sessionId: string;
}

export interface UserSessionDeleteOneInput {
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
   * @param values.sessionId - The session ID from Redis/express-session
   * @param values.ipAddress - The IP address of the client (optional)
   * @param values.userAgent - The user agent string of the client (optional)
   * @param values.expiresAt - When the session should expire
   * @returns The created session object
   * @throws {InvalidCredentialsError} When email or password is incorrect
   */
  async createOne(values: UserSessionCreateInput): Promise<UserSession> {
    const user = await this.userRepository
      .createQueryBuilder('user')
      .where('user.email = :email', { email: values.email })
      .addSelect('user.password')
      .getOne();

    if (!user) {
      throw new InvalidCredentialsError();
    }

    const isValid = await user.verifyPassword(values.password);

    if (!isValid) {
      throw new InvalidCredentialsError();
    }

    const session = this.sessionRepository.create({
      sessionId: values.sessionId,
      userId: user.id,
      ipAddress: values.ipAddress,
      userAgent: values.userAgent,
      expiresAt: values.expiresAt,
    });

    const saved = await this.sessionRepository.save(session);
    return this.toUserSession(saved);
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
    const entity = await this.sessionRepository.findOne({
      where: {
        sessionId: values.sessionId,
        userId: values.userId,
      },
    });

    if (!entity) {
      throw new SessionNotFoundError();
    }

    return this.toUserSession(entity);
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
    const queryBuilder = this.sessionRepository.createQueryBuilder('session');

    // Apply base filters (skip, limit, sortKey, sortValue, date filters)
    applyBaseReadManyFilters(queryBuilder, values);

    // User-specific filter
    queryBuilder.andWhere('session.userId = :userId', {
      userId: values.userId,
    });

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

    return {
      total,
      results,
    };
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
    await this.sessionRepository.delete({
      sessionId: values.sessionId,
    });
  }
}
