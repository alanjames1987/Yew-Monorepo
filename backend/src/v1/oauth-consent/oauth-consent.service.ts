import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { OauthConsentEntity } from './entities/oauth-consent.entity';

import { OauthConsentNotFoundError } from './oauth-consent.error';
import { oauthConsentLogs } from './oauth-consent.log';

import { OauthAccessTokenService } from '../oauth-access-token/oauth-access-token.service';
import { OauthRefreshTokenService } from '../oauth-refresh-token/oauth-refresh-token.service';
import { Caller, callerLabel } from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
import { oauthConsentRecipe } from './oauth-consent.permission';

// Domain types

export interface OauthConsent {
  id: string;
  userId: string;
  oauthClientId: string;
  scope: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface OauthConsentCreateOneInput {
  userId: string;
  oauthClientId: string;
}

export interface OauthConsentReadManyInput extends BaseReadManyInput {
  // Only this person's
  userId?: string;
  caller: Caller;
}

// Service
//
// One row per (userId, oauthClientId) - see the unique index on
// OauthConsentEntity. Revoking a consent (deleteOne) cascades to
// soft-delete every access/refresh token issued under it - a full,
// immediate cutoff, not just "stop issuing new tokens."

@Injectable()
export class OauthConsentService {
  constructor(
    @InjectRepository(OauthConsentEntity)
    private readonly oauthConsentRepository: Repository<OauthConsentEntity>,
    private readonly oauthAccessTokenService: OauthAccessTokenService,
    private readonly oauthRefreshTokenService: OauthRefreshTokenService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toOauthConsent(entity: OauthConsentEntity): OauthConsent {
    return {
      id: entity.id,
      userId: entity.userId,
      oauthClientId: entity.oauthClientId,
      scope: entity.scope,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  async createOne(values: OauthConsentCreateOneInput): Promise<OauthConsent> {
    const context = {
      module: 'OauthConsentService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      oauthConsentLogs.createOneStarting.replace({
        userId: values.userId,
        oauthClientId: values.oauthClientId,
      }),
      context,
    );

    const entity = this.oauthConsentRepository.create({
      userId: values.userId,
      oauthClientId: values.oauthClientId,
      scope: [],
    });

    const saved = await this.oauthConsentRepository.save(entity);

    this.logger.logWithContext(
      oauthConsentLogs.createOneComplete.replace({
        id: saved.id,
        userId: values.userId,
        oauthClientId: values.oauthClientId,
      }),
      context,
    );

    return this.toOauthConsent(saved);
  }

  async readMany(
    values: OauthConsentReadManyInput,
  ): Promise<{ total: number; results: OauthConsent[] }> {
    const context = {
      module: 'OauthConsentService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      oauthConsentLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb = this.oauthConsentRepository.createQueryBuilder('oauth_consent');
    // Only rows this caller's grants reach
    secure(qb, oauthConsentRecipe, 'readMany', values.caller);
    // Only this person's, when asked
    if (values.userId) {
      qb.andWhere('oauth_consent.userId = :onlyUserId', {
        onlyUserId: values.userId,
      });
    }
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('oauth_consent.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      oauthConsentLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toOauthConsent(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<OauthConsent> {
    const entity = await this.findOwned(caller, id, 'readOne');
    return this.toOauthConsent(entity);
  }

  // Internal-only: used by the authorize flow to decide whether to show the
  // consent page or skip straight to issuing a code. Not ownership-checked
  // against a specific id since there's exactly one row per (user, client).
  async readOneForUserAndClient(
    userId: string,
    oauthClientId: string,
  ): Promise<OauthConsent | null> {
    const entity = await this.oauthConsentRepository.findOne({
      where: { userId, oauthClientId },
    });

    return entity ? this.toOauthConsent(entity) : null;
  }

  // Revoking consent is a full, immediate cutoff - cascades to soft-delete
  // every access/refresh token issued under it, not just "stop issuing new
  // ones while old ones keep working until they expire."
  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOwned(caller, id, 'deleteOne');
    await this.revokeEntityAndCascade(entity);
  }

  // Internal-only: used when an oauth_client itself is deleted - cascades
  // the same way revoking consent does, for every consent that client has
  // (not ownership-scoped to one user, since a client can have consents
  // from more than one user).
  async revokeAllForClient(oauthClientId: string): Promise<void> {
    const entities = await this.oauthConsentRepository.find({
      where: { oauthClientId },
    });

    for (const entity of entities) {
      await this.revokeEntityAndCascade(entity);
    }
  }

  private async revokeEntityAndCascade(
    entity: OauthConsentEntity,
  ): Promise<void> {
    await this.oauthAccessTokenService.revokeAllForConsent(entity.id);
    await this.oauthRefreshTokenService.revokeAllForConsent(entity.id);

    await this.oauthConsentRepository.softRemove(entity);

    this.logger.logWithContext(
      oauthConsentLogs.deleteOneComplete.replace({
        id: entity.id,
        userId: entity.userId,
      }),
      {
        module: 'OauthConsentService',
        method: 'revokeEntityAndCascade',
        ...this.contextService.getLoggingContext(),
        userId: entity.userId,
      },
    );
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // anyone else's is "not found"
  private async findOwned(
    caller: Caller,
    id: string,
    method: 'readOne' | 'deleteOne',
  ): Promise<OauthConsentEntity> {
    const entity = await secure(
      this.oauthConsentRepository
        .createQueryBuilder('oauth_consent')
        .where('oauth_consent.id = :id', { id }),
      oauthConsentRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        oauthConsentLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'OauthConsentService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new OauthConsentNotFoundError(id);
    }

    return entity;
  }
}
