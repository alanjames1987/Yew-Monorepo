import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { isUniqueViolation } from '../../common/database/postgres-error';
import {
  Caller,
  actingUserId,
  organizationFor,
} from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';

import { TeamUserIntegrationEntity } from './entities/team-user-integration.entity';
import { teamUserIntegrationRecipe } from './team-user-integration.permission';
import {
  TeamUserIntegrationAlreadyExistsError,
  TeamUserIntegrationInvalidError,
  TeamUserIntegrationNotFoundError,
} from './team-user-integration.error';
import { teamUserIntegrationLogs } from './team-user-integration.log';

// Domain types

export interface TeamUserIntegration {
  id: string;
  teamId: string;
  userIntegrationId: string;
  // For showing the share without more requests
  teamName: string;
  organizationId: string;
  userIntegrationName: string;
  userIntegrationDomain: string;
  ownerUserId: string;
  createdAt: Date;
}

export interface TeamUserIntegrationCreateOneInput {
  caller: Caller;
  teamId: string;
  userIntegrationId: string;
}

export interface TeamUserIntegrationReadManyInput {
  caller: Caller;
  teamId?: string;
  userIntegrationId?: string;
}

// Service

@Injectable()
export class TeamUserIntegrationService {
  constructor(
    @InjectRepository(TeamUserIntegrationEntity)
    private readonly repository: Repository<TeamUserIntegrationEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private logContext(method: string): LogContext {
    return {
      module: 'TeamUserIntegrationService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  private query(caller: Caller, method: 'readMany' | 'deleteOne') {
    const qb = this.repository
      .createQueryBuilder('share')
      .innerJoin('share.team', 'team')
      .innerJoin('share.userIntegration', 'user_integration')
      .select([
        'share.id AS id',
        'share.team_id AS "teamId"',
        'share.user_integration_id AS "userIntegrationId"',
        'team.name AS "teamName"',
        'team.organization_id AS "organizationId"',
        'user_integration.name AS "userIntegrationName"',
        'user_integration.integration_domain AS "userIntegrationDomain"',
        'user_integration.user_id AS "ownerUserId"',
        'share.created_at AS "createdAt"',
      ]);
    secure(qb, teamUserIntegrationRecipe, method, caller);
    return qb;
  }

  /**
   * Share an integration with a team. Only its owner can, and only with a
   * team in the integration's own organization, which is the one the
   * request runs in (Trello ejNdM3Ei).
   */
  async createOne(
    values: TeamUserIntegrationCreateOneInput,
  ): Promise<TeamUserIntegration> {
    const userId = actingUserId(values.caller);
    const organizationId = organizationFor(values.caller);
    const manager = this.repository.manager;

    const [allowed] = await manager.query(
      `SELECT 1
       FROM user_integration, team, organization_user
       WHERE user_integration.id = $1
         AND user_integration.user_id = $3
         AND user_integration.deleted_at IS NULL
         AND user_integration.organization_id = $4
         AND team.id = $2
         AND team.organization_id = $4
         AND organization_user.organization_id = team.organization_id
         AND organization_user.user_id = $3`,
      [values.userIntegrationId, values.teamId, userId, organizationId],
    );
    if (!allowed) {
      throw new TeamUserIntegrationInvalidError();
    }

    let saved: TeamUserIntegrationEntity;
    try {
      saved = await this.repository.save(
        this.repository.create({
          teamId: values.teamId,
          userIntegrationId: values.userIntegrationId,
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new TeamUserIntegrationAlreadyExistsError();
      }
      throw error;
    }

    this.logger.logWithContext(
      teamUserIntegrationLogs.createOneComplete.replace({
        userIntegrationId: values.userIntegrationId,
        teamId: values.teamId,
      }),
      this.logContext('createOne'),
    );

    const [result] = await this.query(values.caller, 'readMany')
      .andWhere('share.id = :id', { id: saved.id })
      .getRawMany<TeamUserIntegration>();
    return result;
  }

  /**
   * Shares of your own integrations, and shares with teams you're on.
   * Narrow by team or by integration.
   */
  async readMany(
    values: TeamUserIntegrationReadManyInput,
  ): Promise<TeamUserIntegration[]> {
    const userId = actingUserId(values.caller);
    const qb = this.query(values.caller, 'readMany').andWhere(
      `(user_integration.user_id = :userId OR share.team_id IN (SELECT team_id FROM team_user WHERE user_id = :userId))`,
      { userId },
    );
    if (values.teamId) {
      qb.andWhere('share.team_id = :teamId', { teamId: values.teamId });
    }
    if (values.userIntegrationId) {
      qb.andWhere('share.user_integration_id = :userIntegrationId', {
        userIntegrationId: values.userIntegrationId,
      });
    }
    qb.orderBy('team.name', 'ASC').addOrderBy('user_integration.name', 'ASC');
    return qb.getRawMany<TeamUserIntegration>();
  }

  /** Stop sharing. Only the integration's owner can. */
  async deleteOne(caller: Caller, id: string): Promise<void> {
    const userId = actingUserId(caller);
    const [found] = await this.query(caller, 'deleteOne')
      .andWhere('share.id = :id', { id })
      .andWhere('user_integration.user_id = :userId', { userId })
      .getRawMany();
    if (!found) {
      throw new TeamUserIntegrationNotFoundError(id);
    }

    await this.repository.delete({ id });

    this.logger.logWithContext(
      teamUserIntegrationLogs.deleteOneComplete.replace({ id }),
      this.logContext('deleteOne'),
    );
  }

  // Someone left an organization: unshare their integrations from its teams
  async deleteManyForUserInOrganization(
    userId: string,
    organizationId: string,
    manager: EntityManager = this.repository.manager,
  ): Promise<void> {
    await manager.query(
      `DELETE FROM team_user_integration
       WHERE team_id IN (SELECT id FROM team WHERE organization_id = $2)
         AND user_integration_id IN (SELECT id FROM user_integration WHERE user_id = $1)`,
      [userId, organizationId],
    );
  }
}
