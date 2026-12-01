import { randomBytes } from 'crypto';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { OauthRefreshTokenEntity } from './entities/oauth-refresh-token.entity';

import {
  OauthRefreshTokenInvalidError,
  OauthRefreshTokenNotFoundError,
} from './oauth-refresh-token.error';
import { oauthRefreshTokenLogs } from './oauth-refresh-token.log';
import { REFRESH_TOKEN_TTL_MS } from './oauth-refresh-token.constants';

import {
  OauthAccessTokenService,
  type OauthAccessToken,
} from '../oauth-access-token/oauth-access-token.service';

// Domain types

export interface OauthRefreshToken {
  id: string;
  oauthClientId: string;
  userId: string;
  oauthConsentId: string;
  accessTokenId: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface OauthRefreshTokenIssueOneInput {
  oauthClientId: string;
  userId: string;
  oauthConsentId: string;
  accessTokenId: string;
}

export interface OauthRefreshTokenReadManyInput extends BaseReadManyInput {
  userId: string;
}

export interface OauthRefreshTokenRotateOutput {
  accessToken: string;
  refreshToken: string;
  accessTokenRecord: OauthAccessToken;
  refreshTokenRecord: OauthRefreshToken;
}

// Service
//
// Same shape as OauthAccessTokenService - see that service's
// comment and plans/mcp-oauth-authorization.md. rotateOne() is the one
// piece specific to refresh tokens: OAuth 2.1 requires rotating refresh
// tokens for public clients, so every use revokes the old access+refresh
// pair (explicit revocation, not passive expiry - deletedAt set on both
// immediately) and issues a brand new pair as new rows.

@Injectable()
export class OauthRefreshTokenService {
  constructor(
    @InjectRepository(OauthRefreshTokenEntity)
    private readonly oauthRefreshTokenRepository: Repository<OauthRefreshTokenEntity>,
    private readonly oauthAccessTokenService: OauthAccessTokenService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toOauthRefreshToken(
    entity: OauthRefreshTokenEntity,
  ): OauthRefreshToken {
    return {
      id: entity.id,
      oauthClientId: entity.oauthClientId,
      userId: entity.userId,
      oauthConsentId: entity.oauthConsentId,
      accessTokenId: entity.accessTokenId,
      expiresAt: entity.expiresAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  async issueOne(
    values: OauthRefreshTokenIssueOneInput,
  ): Promise<{ token: string; refreshToken: OauthRefreshToken }> {
    const context = {
      module: 'OauthRefreshTokenService',
      method: 'issueOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    const entity = this.oauthRefreshTokenRepository.create({
      token,
      oauthClientId: values.oauthClientId,
      userId: values.userId,
      oauthConsentId: values.oauthConsentId,
      accessTokenId: values.accessTokenId,
      expiresAt,
    });

    const saved = await this.oauthRefreshTokenRepository.save(entity);

    this.logger.logWithContext(
      oauthRefreshTokenLogs.issueOneComplete.replace({
        id: saved.id,
        userId: values.userId,
        oauthClientId: values.oauthClientId,
      }),
      context,
    );

    return { token, refreshToken: this.toOauthRefreshToken(saved) };
  }

  // Validates + rotates in one step: the old access/refresh pair is
  // revoked (explicit, immediate - not left to expire) and a new pair is
  // issued as new rows, preserving the old ones for audit. Throws
  // OauthRefreshTokenInvalidError for anything not currently valid,
  // including a token that's already been rotated once before (replay of
  // a superseded refresh token must fail, not silently succeed).
  async rotateOne(token: string): Promise<OauthRefreshTokenRotateOutput> {
    const payload = await this.oauthRefreshTokenRepository.findOne({
      where: { token, expiresAt: MoreThan(new Date()) },
    });

    if (!payload) {
      this.logger.errorWithContext(
        oauthRefreshTokenLogs.rotateOneInvalidError,
        '',
        {
          module: 'OauthRefreshTokenService',
          method: 'rotateOne',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new OauthRefreshTokenInvalidError();
    }

    await this.oauthAccessTokenService.revokeOne(
      payload.userId,
      payload.accessTokenId,
    );
    await this.revokeByToken(token);

    const { token: accessToken, accessToken: accessTokenRecord } =
      await this.oauthAccessTokenService.issueOne({
        oauthClientId: payload.oauthClientId,
        userId: payload.userId,
        oauthConsentId: payload.oauthConsentId,
      });

    const { token: refreshToken, refreshToken: refreshTokenRecord } =
      await this.issueOne({
        oauthClientId: payload.oauthClientId,
        userId: payload.userId,
        oauthConsentId: payload.oauthConsentId,
        accessTokenId: accessTokenRecord.id,
      });

    return { accessToken, refreshToken, accessTokenRecord, refreshTokenRecord };
  }

  async readMany(
    values: OauthRefreshTokenReadManyInput,
  ): Promise<{ total: number; results: OauthRefreshToken[] }> {
    const context = {
      module: 'OauthRefreshTokenService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      oauthRefreshTokenLogs.readManyStarting.replace({
        userId: values.userId,
      }),
      context,
    );

    const qb = this.oauthRefreshTokenRepository.createQueryBuilder(
      'oauth_refresh_token',
    );
    qb.where('oauth_refresh_token.user_id = :userId', {
      userId: values.userId,
    });
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('oauth_refresh_token.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      oauthRefreshTokenLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toOauthRefreshToken(entity)),
    };
  }

  async readOne(userId: string, id: string): Promise<OauthRefreshToken> {
    const entity = await this.findOwned(userId, id);
    return this.toOauthRefreshToken(entity);
  }

  async revokeOne(userId: string, id: string): Promise<void> {
    const entity = await this.findOwned(userId, id);
    await this.revokeEntity(entity);
  }

  private async revokeByToken(token: string): Promise<void> {
    const entity = await this.oauthRefreshTokenRepository.findOne({
      where: { token },
    });

    if (!entity) {
      return;
    }

    await this.revokeEntity(entity);
  }

  // Internal-only: consent-grant cascade revokes every refresh token for a
  // given consent.
  async revokeAllForConsent(oauthConsentId: string): Promise<void> {
    const entities = await this.oauthRefreshTokenRepository.find({
      where: { oauthConsentId },
    });

    for (const entity of entities) {
      await this.revokeEntity(entity);
    }
  }

  private async revokeEntity(entity: OauthRefreshTokenEntity): Promise<void> {
    await this.oauthRefreshTokenRepository.softRemove(entity);

    this.logger.logWithContext(
      oauthRefreshTokenLogs.revokeOneComplete.replace({ id: entity.id }),
      {
        module: 'OauthRefreshTokenService',
        method: 'revokeEntity',
        ...this.contextService.getLoggingContext(),
      },
    );
  }

  private async findOwned(
    userId: string,
    id: string,
  ): Promise<OauthRefreshTokenEntity> {
    const entity = await this.oauthRefreshTokenRepository.findOne({
      where: { id, userId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        oauthRefreshTokenLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'OauthRefreshTokenService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new OauthRefreshTokenNotFoundError(id);
    }

    return entity;
  }
}
