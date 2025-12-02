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
  lastAccessedAt: Date;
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
   */
  private toUserSession(entity: UserSessionEntity): UserSession {
    return {
      id: entity.id,
      sessionId: entity.sessionId,
      userId: entity.userId,
      ipAddress: entity.ipAddress,
      userAgent: entity.userAgent,
      expiresAt: entity.expiresAt,
      lastAccessedAt: entity.lastAccessedAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  /**
   * Create a new session (login)
   * Authenticates user and creates session record
   */
  async createOne(values: UserSessionCreateInput): Promise<UserSession> {
    // Find user with password field (normally excluded)
    const user = await this.userRepository
      .createQueryBuilder('user')
      .where('user.email = :email', { email: values.email })
      .addSelect('user.password')
      .getOne();

    if (!user) {
      throw new InvalidCredentialsError();
    }

    // Verify password
    const isValid = await user.verifyPassword(values.password);

    if (!isValid) {
      throw new InvalidCredentialsError();
    }

    // Create session
    const session = this.sessionRepository.create({
      sessionId: values.sessionId,
      userId: user.id,
      ipAddress: values.ipAddress || null,
      userAgent: values.userAgent || null,
      expiresAt: values.expiresAt,
      lastAccessedAt: new Date(),
    });

    const saved = await this.sessionRepository.save(session);
    return this.toUserSession(saved);
  }

  /**
   * Read all sessions for a user with pagination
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
      queryBuilder.orderBy('session.lastAccessedAt', 'DESC');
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
   * Read one specific session for a user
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
   * Delete a specific session
   */
  async deleteOne(values: UserSessionDeleteOneInput): Promise<void> {
    await this.sessionRepository.delete({
      sessionId: values.sessionId,
    });
  }

  /**
   * Cleanup expired sessions (run periodically)
   */
  async cleanupExpired(): Promise<void> {
    await this.sessionRepository.delete({
      expiresAt: LessThan(new Date()),
    });
  }
}
