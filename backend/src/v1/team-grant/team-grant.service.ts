import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { Caller } from '../../common/permission/caller';
import {
  reachableOrganizationIds,
  secure,
} from '../../common/permission/secure';
import { assertOrganizationHasAdmin } from '../../common/permission/admins';
import { PERMISSIONS } from '../permission/permission.list';

import { TeamGrantEntity } from './entities/team-grant.entity';
import { teamGrantRecipe } from './team-grant.permission';
import { TeamGrantTeamNotFoundError } from './team-grant.error';
import { teamGrantLogs } from './team-grant.log';

export interface TeamGrantUpdateManyInput {
  caller: Caller;
  teamId: string;
  // Every permission the team should hold; the rest are removed
  permissions: string[];
}

// Service

@Injectable()
export class TeamGrantService {
  constructor(
    @InjectRepository(TeamGrantEntity)
    private readonly teamGrantRepository: Repository<TeamGrantEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private logContext(method: string): LogContext {
    return {
      module: 'TeamGrantService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  // The team's organization, if the caller holds the permission there;
  // otherwise the team is "not found"
  private async organizationOf(
    caller: Caller,
    teamId: string,
    permission: string,
    manager: EntityManager = this.teamGrantRepository.manager,
  ): Promise<string> {
    const [team]: { organization_id: string }[] = await manager.query(
      'SELECT organization_id FROM team WHERE id = $1',
      [teamId],
    );
    if (!team) {
      throw new TeamGrantTeamNotFoundError(teamId);
    }
    if (caller.kind === 'user') {
      const reachable = await reachableOrganizationIds(
        manager,
        caller,
        permission,
      );
      if (!reachable.includes(team.organization_id)) {
        throw new TeamGrantTeamNotFoundError(teamId);
      }
    }
    return team.organization_id;
  }

  // Every permission a team holds
  async readMany(caller: Caller, teamId: string): Promise<string[]> {
    await this.organizationOf(caller, teamId, 'teamGrant.readMany');
    const qb = this.teamGrantRepository.createQueryBuilder('team_grant');
    secure(qb, teamGrantRecipe, 'readMany', caller);
    qb.andWhere('team_grant.teamId = :teamId', { teamId });
    qb.orderBy('team_grant.permission', 'ASC');
    const entities = await qb.getMany();
    return entities.map((entity) => entity.permission);
  }

  // Makes a team's permissions exactly `permissions`. Refused if that
  // leaves the organization with nobody who can do everything.
  async updateMany(values: TeamGrantUpdateManyInput): Promise<string[]> {
    const wanted = new Set(values.permissions);
    let added = 0;
    let removed = 0;

    await this.teamGrantRepository.manager.transaction(async (manager) => {
      const organizationId = await this.organizationOf(
        values.caller,
        values.teamId,
        'teamGrant.updateMany',
        manager,
      );
      const repository = manager.getRepository(TeamGrantEntity);
      const qb = repository.createQueryBuilder('team_grant');
      secure(qb, teamGrantRecipe, 'updateMany', values.caller);
      qb.andWhere('team_grant.teamId = :teamId', { teamId: values.teamId });
      const current = await qb.getMany();

      const stale = current.filter((grant) => !wanted.has(grant.permission));
      if (stale.length) {
        await repository.delete(stale.map((grant) => grant.id));
      }
      removed = stale.length;

      const have = new Set(current.map((grant) => grant.permission));
      const fresh = [...wanted].filter((permission) => !have.has(permission));
      await this.createMany(values.teamId, fresh, manager);
      added = fresh.length;

      await assertOrganizationHasAdmin(manager, organizationId);
    });

    this.logger.logWithContext(
      teamGrantLogs.updateManyComplete.replace({
        teamId: values.teamId,
        added,
        removed,
      }),
      this.logContext('updateMany'),
    );

    return this.readMany(values.caller, values.teamId);
  }

  // Give a team permissions, inside the caller's transaction
  async createMany(
    teamId: string,
    permissions: readonly string[],
    manager: EntityManager = this.teamGrantRepository.manager,
  ): Promise<void> {
    if (permissions.length === 0) {
      return;
    }
    const repository = manager.getRepository(TeamGrantEntity);
    await repository.save(
      permissions.map((permission) =>
        repository.create({ teamId, permission }),
      ),
    );
  }

  // Every permission that can be given
  available(): string[] {
    return [...PERMISSIONS];
  }
}
