import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';
import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { GrantEntity } from './entities/grant.entity';

import { grantLogs } from './grant.log';
import { Caller } from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
import { grantRecipe } from './grant.permission';

// Domain types

export interface Grant {
  id: string;
  userId: string;
  organizationId: string | null;
  teamId: string | null;
  permission: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface GrantCreateOneInput {
  userId: string;
  // exactly one of these two
  organizationId?: string | null;
  teamId?: string | null;
  permission: string;
}

export interface GrantReadMeInput extends BaseReadManyInput {
  caller: Caller;
  // A team grant counts as being in its team's organization
  inOrganizationIds?: string[];
  ninOrganizationIds?: string[];
}

// Service

@Injectable()
export class GrantService {
  constructor(
    @InjectRepository(GrantEntity)
    private readonly grantRepository: Repository<GrantEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toGrant(entity: GrantEntity): Grant {
    return {
      id: entity.id,
      userId: entity.userId,
      organizationId: entity.organizationId,
      teamId: entity.teamId,
      permission: entity.permission,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private logContext(method: string): LogContext {
    return {
      module: 'GrantService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  // Pass a manager to write inside the caller's transaction
  async createOne(
    values: GrantCreateOneInput,
    manager: EntityManager = this.grantRepository.manager,
  ): Promise<Grant> {
    const repository = manager.getRepository(GrantEntity);
    const saved = await repository.save(
      repository.create({
        userId: values.userId,
        organizationId: values.organizationId ?? null,
        teamId: values.teamId ?? null,
        permission: values.permission,
      }),
    );

    this.logger.logWithContext(
      grantLogs.createOneComplete.replace({
        id: saved.id,
        permission: saved.permission,
      }),
      this.logContext('createOne'),
    );

    return this.toGrant(saved);
  }

  // The caller's own grants, in every organization and team
  async readMe(
    values: GrantReadMeInput,
  ): Promise<{ total: number; results: Grant[] }> {
    const qb = this.grantRepository
      .createQueryBuilder('grant')
      .leftJoin('grant.team', 'team');
    // `own`: only the caller's own grants
    secure(qb, grantRecipe, 'readMe', values.caller);
    applyBaseReadManyFilters(qb, values);

    const organizationId =
      'COALESCE(grant.organizationId, team.organizationId)';
    if (values.inOrganizationIds?.length) {
      qb.andWhere(`${organizationId} IN (:...inOrganizationIds)`, {
        inOrganizationIds: values.inOrganizationIds,
      });
    }
    if (values.ninOrganizationIds?.length) {
      qb.andWhere(`${organizationId} NOT IN (:...ninOrganizationIds)`, {
        ninOrganizationIds: values.ninOrganizationIds,
      });
    }

    qb.orderBy('grant.permission', 'ASC');
    qb.addOrderBy('grant.id', 'ASC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      grantLogs.readMeComplete.replace({ total }),
      this.logContext('readMe'),
    );

    return {
      total,
      results: entities.map((entity) => this.toGrant(entity)),
    };
  }
}
