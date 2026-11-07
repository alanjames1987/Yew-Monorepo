import { randomBytes } from 'crypto';

import { Injectable, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { default as Redis } from 'ioredis';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { OauthAccessTokenEntity } from './entities/oauth-access-token.entity';

import { OauthAccessTokenNotFoundError } from './oauth-access-token.error';
import { oauthAccessTokenLogs } from './oauth-access-token.log';
import {
  ACCESS_TOKEN_TTL_MS,
  ACCESS_TOKEN_REDIS_PREFIX,
} from './oauth-access-token.constants';

// Domain types

export interface OauthAccessToken {
  id: string;
  oauthClientId: string;
  userId: string;
  oauthConsentId: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface OauthAccessTokenIssueOneInput {
  oauthClientId: string;
  userId: string;
  oauthConsentId: string;
}

export interface OauthAccessTokenValidation {
  oauthClientId: string;
  userId: string;
  oauthConsentId: string;
}

export interface OauthAccessTokenReadManyInput extends BaseReadManyInput {
  userId: string;
}

interface RedisPayload {
  oauthClientId: string;
  userId: string;
  oauthConsentId: string;
}

// Service
//
// Same dual-store shape as the existing session system: Redis is the live
// path every MCP request actually reads (oauth_access_token:<token> ->
// JSON payload, TTL'd to match expiresAt), Postgres is the parallel
// audit/management record. One immutable row per issuance - rotation
// creates a new row rather than mutating this one - see
// plans/mcp-oauth-authorization.md.

@Injectable()
export class OauthAccessTokenService {
  constructor(
    @InjectRepository(OauthAccessTokenEntity)
    private readonly oauthAccessTokenRepository: Repository<OauthAccessTokenEntity>,
    @Inject('REDIS_CLIENT')
    private readonly redisClient: Redis,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toOauthAccessToken(entity: OauthAccessTokenEntity): OauthAccessToken {
    return {
      id: entity.id,
      oauthClientId: entity.oauthClientId,
      userId: entity.userId,
      oauthConsentId: entity.oauthConsentId,
      expiresAt: entity.expiresAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  // Returns the raw token value alongside the domain object - the only
  // point in its lifecycle where the real value is ever available, since
  // nothing re-reads it back out of Postgres/Redis afterward (validateOne
  // takes the token as an input to look up, never returns one).
  async issueOne(
    values: OauthAccessTokenIssueOneInput,
  ): Promise<{ token: string; accessToken: OauthAccessToken }> {
    const context = {
      module: 'OauthAccessTokenService',
      method: 'issueOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_MS);

    const entity = this.oauthAccessTokenRepository.create({
      token,
      oauthClientId: values.oauthClientId,
      userId: values.userId,
      oauthConsentId: values.oauthConsentId,
      expiresAt,
    });

    const saved = await this.oauthAccessTokenRepository.save(entity);

    const payload: RedisPayload = {
      oauthClientId: values.oauthClientId,
      userId: values.userId,
      oauthConsentId: values.oauthConsentId,
    };

    await this.redisClient.set(
      `${ACCESS_TOKEN_REDIS_PREFIX}${token}`,
      JSON.stringify(payload),
      'PX',
      ACCESS_TOKEN_TTL_MS,
    );

    this.logger.logWithContext(
      oauthAccessTokenLogs.issueOneComplete.replace({
        id: saved.id,
        userId: values.userId,
        oauthClientId: values.oauthClientId,
      }),
      context,
    );

    return { token, accessToken: this.toOauthAccessToken(saved) };
  }

  // The fast validation path every MCP request goes through - Redis only,
  // no Postgres read. A token absent from Redis (expired, revoked, or
  // never valid) is simply not found - no distinction surfaced here
  // between those cases, the caller just gets null.
  async validateOne(token: string): Promise<OauthAccessTokenValidation | null> {
    const raw = await this.redisClient.get(
      `${ACCESS_TOKEN_REDIS_PREFIX}${token}`,
    );

    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as RedisPayload;
  }

  async readMany(
    values: OauthAccessTokenReadManyInput,
  ): Promise<{ total: number; results: OauthAccessToken[] }> {
    const context = {
      module: 'OauthAccessTokenService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      oauthAccessTokenLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb =
      this.oauthAccessTokenRepository.createQueryBuilder('oauth_access_token');
    qb.where('oauth_access_token.user_id = :userId', { userId: values.userId });
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('oauth_access_token.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      oauthAccessTokenLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toOauthAccessToken(entity)),
    };
  }

  async readOne(userId: string, id: string): Promise<OauthAccessToken> {
    const entity = await this.findOwned(userId, id);
    return this.toOauthAccessToken(entity);
  }

  // Revokes by db id - used by the authenticated management CRUD endpoint
  // (a human explicitly revoking one token) and by consent-grant cascade.
  async revokeOne(userId: string, id: string): Promise<void> {
    const entity = await this.findOwned(userId, id);
    await this.revokeEntity(entity);
  }

  // Revokes by the raw token value - used during refresh rotation, where
  // the caller has the token string but not its db id, and ownership is
  // already established by the refresh flow itself.
  async revokeByToken(token: string): Promise<void> {
    const entity = await this.oauthAccessTokenRepository.findOne({
      where: { token },
    });

    if (!entity) {
      return;
    }

    await this.revokeEntity(entity);
  }

  // Internal-only: consent-grant cascade revokes every token for a given
  // consent, without an individual id or token value in hand.
  async revokeAllForConsent(oauthConsentId: string): Promise<void> {
    const entities = await this.oauthAccessTokenRepository.find({
      where: { oauthConsentId },
    });

    for (const entity of entities) {
      await this.revokeEntity(entity);
    }
  }

  private async revokeEntity(entity: OauthAccessTokenEntity): Promise<void> {
    await this.redisClient.del(`${ACCESS_TOKEN_REDIS_PREFIX}${entity.token}`);
    await this.oauthAccessTokenRepository.softRemove(entity);

    this.logger.logWithContext(
      oauthAccessTokenLogs.revokeOneComplete.replace({ id: entity.id }),
      {
        module: 'OauthAccessTokenService',
        method: 'revokeEntity',
        ...this.contextService.getLoggingContext(),
      },
    );
  }

  private async findOwned(
    userId: string,
    id: string,
  ): Promise<OauthAccessTokenEntity> {
    const entity = await this.oauthAccessTokenRepository.findOne({
      where: { id, userId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        oauthAccessTokenLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'OauthAccessTokenService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new OauthAccessTokenNotFoundError(id);
    }

    return entity;
  }
}
