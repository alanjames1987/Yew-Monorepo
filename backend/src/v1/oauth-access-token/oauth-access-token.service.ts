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

import { OauthAccessTokenEntity } from './entities/oauth-access-token.entity';

import { OauthAccessTokenNotFoundError } from './oauth-access-token.error';
import { oauthAccessTokenLogs } from './oauth-access-token.log';
import { ACCESS_TOKEN_TTL_MS } from './oauth-access-token.constants';
import { Caller, callerLabel } from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
import { oauthAccessTokenRecipe } from './oauth-access-token.permission';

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
  // The organization the user connected the app to: the token only works
  // there (Trello ejNdM3Ei)
  organizationId: string;
}

export interface OauthAccessTokenReadManyInput extends BaseReadManyInput {
  caller: Caller;
}

// Service
//
// Postgres is both what every MCP request is checked against and the
// audit/management record. One immutable row per issuance - rotation
// creates a new row rather than mutating this one - see
// plans/mcp-oauth-authorization.md.

@Injectable()
export class OauthAccessTokenService {
  constructor(
    @InjectRepository(OauthAccessTokenEntity)
    private readonly oauthAccessTokenRepository: Repository<OauthAccessTokenEntity>,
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
  // nothing re-reads it back out of Postgres afterward (validateOne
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

  // The validation path every MCP request goes through. A token that's
  // expired, revoked (soft-deleted) or never valid is simply not found - no
  // distinction surfaced here between those cases, the caller just gets
  // null.
  async validateOne(token: string): Promise<OauthAccessTokenValidation | null> {
    const entity = await this.oauthAccessTokenRepository.findOne({
      where: { token, expiresAt: MoreThan(new Date()) },
    });

    if (!entity) {
      return null;
    }

    // The token's organization is its consent's (a revoked consent revokes
    // its tokens, so a live token's consent is live)
    const [consent]: { organization_id: string }[] =
      await this.oauthAccessTokenRepository.manager.query(
        'SELECT organization_id FROM oauth_consent WHERE id = $1',
        [entity.oauthConsentId],
      );
    if (!consent) {
      return null;
    }

    return {
      oauthClientId: entity.oauthClientId,
      userId: entity.userId,
      oauthConsentId: entity.oauthConsentId,
      organizationId: consent.organization_id,
    };
  }

  async readMany(
    values: OauthAccessTokenReadManyInput,
  ): Promise<{ total: number; results: OauthAccessToken[] }> {
    const context = {
      module: 'OauthAccessTokenService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      oauthAccessTokenLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb =
      this.oauthAccessTokenRepository.createQueryBuilder('oauth_access_token');
    // Only rows this caller's grants reach
    secure(qb, oauthAccessTokenRecipe, 'readMany', values.caller);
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

  async readOne(caller: Caller, id: string): Promise<OauthAccessToken> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toOauthAccessToken(entity);
  }

  // Revokes by db id - used by the authenticated management CRUD endpoint
  // (a human explicitly revoking one token) and by consent-grant cascade.
  async revokeOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'revokeOne');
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

  // Finds a row only if this caller's grants reach it with this method, so
  // anyone else's is "not found"
  private async findOwned(
    caller: Caller,
    id: string,
    method: 'readOne' | 'revokeOne',
  ): Promise<OauthAccessTokenEntity> {
    const entity = await secure(
      this.oauthAccessTokenRepository
        .createQueryBuilder('oauth_access_token')
        .where('oauth_access_token.id = :id', { id }),
      oauthAccessTokenRecipe,
      method,
      caller,
    ).getOne();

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
