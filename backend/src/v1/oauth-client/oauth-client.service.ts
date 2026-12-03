import { randomBytes } from 'crypto';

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

import { OauthClientEntity } from './entities/oauth-client.entity';

import { OauthClientNotFoundError } from './oauth-client.error';
import { oauthClientLogs } from './oauth-client.log';

import { OauthConsentService } from '../oauth-consent/oauth-consent.service';
import { Caller } from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
import { oauthClientRecipe } from './oauth-client.permission';

// Domain types

export interface OauthClient {
  id: string;
  clientId: string;
  clientName: string | null;
  redirectUris: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface OauthClientRegisterInput {
  clientName?: string;
  redirectUris: string[];
}

export interface OauthClientReadManyInput extends BaseReadManyInput {
  caller: Caller;
  clientName?: string;
}

// Service
//
// Public clients only (see plans/mcp-oauth-authorization.md) - no secret is
// ever generated or stored. deleteOne cascades to every consent (and
// therefore every token) issued for the client, via OauthConsentService -
// deleting a client is a superset of revoking its consent.

@Injectable()
export class OauthClientService {
  constructor(
    @InjectRepository(OauthClientEntity)
    private readonly oauthClientRepository: Repository<OauthClientEntity>,
    private readonly oauthConsentService: OauthConsentService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toOauthClient(entity: OauthClientEntity): OauthClient {
    return {
      id: entity.id,
      clientId: entity.clientId,
      clientName: entity.clientName,
      redirectUris: entity.redirectUris,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  // Dynamic Client Registration (RFC 7591) - called either by a harness
  // itself on first connection, or once by hand for OMP (which doesn't
  // support DCR). No auth required to call this - see plan doc's
  // "no rate limiting yet" decision.
  async registerOne(values: OauthClientRegisterInput): Promise<OauthClient> {
    const context = {
      module: 'OauthClientService',
      method: 'registerOne',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(
      oauthClientLogs.registerOneStarting.replace({
        clientName: values.clientName || '(unnamed)',
      }),
      context,
    );

    const entity = this.oauthClientRepository.create({
      clientId: randomBytes(32).toString('base64url'),
      clientName: values.clientName || null,
      redirectUris: values.redirectUris,
    });

    const saved = await this.oauthClientRepository.save(entity);

    this.logger.logWithContext(
      oauthClientLogs.registerOneComplete.replace({
        id: saved.id,
        clientName: values.clientName || '(unnamed)',
      }),
      context,
    );

    return this.toOauthClient(saved);
  }

  async readMany(
    values: OauthClientReadManyInput,
  ): Promise<{ total: number; results: OauthClient[] }> {
    const context = {
      module: 'OauthClientService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(oauthClientLogs.readManyStarting, context);

    const qb = this.oauthClientRepository.createQueryBuilder('oauth_client');
    // `all`: every client, for anyone holding oauthClient.readMany
    secure(qb, oauthClientRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);

    if (values.clientName) {
      qb.andWhere('oauth_client.clientName = :clientName', {
        clientName: values.clientName,
      });
    }

    qb.orderBy('oauth_client.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      oauthClientLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toOauthClient(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<OauthClient> {
    const entity = await this.findById(caller, id, 'readOne');
    return this.toOauthClient(entity);
  }

  // Internal-only: used by the OAuth flow endpoints (authorize/token) to
  // validate a client_id presented on the wire. Never exposed over the API
  // directly - callers go through readOne() by our own db id instead.
  async readOneByClientId(clientId: string): Promise<OauthClient | null> {
    const entity = await this.oauthClientRepository.findOne({
      where: { clientId },
    });

    return entity ? this.toOauthClient(entity) : null;
  }

  // Deleting a client cascades to every consent (and therefore every
  // access/refresh token) tied to it - a superset of revoking one consent.
  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findById(caller, id, 'deleteOne');

    await this.oauthConsentService.revokeAllForClient(entity.id);

    await this.oauthClientRepository.softRemove(entity);

    this.logger.logWithContext(
      oauthClientLogs.deleteOneComplete.replace({ id }),
      {
        module: 'OauthClientService',
        method: 'deleteOne',
        ...this.contextService.getLoggingContext(),
      },
    );
  }

  private async findById(
    caller: Caller,
    id: string,
    method: 'readOne' | 'deleteOne',
  ): Promise<OauthClientEntity> {
    const entity = await secure(
      this.oauthClientRepository
        .createQueryBuilder('oauth_client')
        .where('oauth_client.id = :id', { id }),
      oauthClientRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        oauthClientLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'OauthClientService',
          method: 'findById',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new OauthClientNotFoundError(id);
    }

    return entity;
  }
}
