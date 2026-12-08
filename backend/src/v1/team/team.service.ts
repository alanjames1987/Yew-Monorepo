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

import { isForeignKeyViolation } from '../../common/database/postgres-error';

import { OrganizationNotFoundError } from '../organization/organization.error';

import { TeamDefaultDeleteError, TeamNotFoundError } from './team.error';

import { TeamEntity } from './entities/team.entity';

import { teamLogs } from './team.log';
import { Caller } from '../../common/permission/caller';
import { secure, assertWrite } from '../../common/permission/secure';
import { teamRecipe } from './team.permission';
import { TeamGrantService } from '../team-grant/team-grant.service';
import { MEMBER_PERMISSIONS } from '../permission/permission.list';
import { assertOrganizationHasAdmin } from '../../common/permission/admins';

const DEFAULT_TEAM_NAME = 'Main';
const ADMINS_TEAM_NAME = 'Admins';

// Domain types

export interface Team {
  id: string;
  organizationId: string;
  name: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface TeamCreateOneInput {
  caller: Caller;
  organizationId: string;
  name: string;
}

export interface TeamUpdateOneInput {
  caller: Caller;
  id: string;
  name: string;
}

export interface TeamReadManyInput extends BaseReadManyInput {
  caller: Caller;
  organizationId?: string;
}

// Service

@Injectable()
export class TeamService {
  constructor(
    @InjectRepository(TeamEntity)
    private readonly teamRepository: Repository<TeamEntity>,
    private readonly teamGrantService: TeamGrantService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toTeam(entity: TeamEntity): Team {
    return {
      id: entity.id,
      organizationId: entity.organizationId,
      name: entity.name,
      isDefault: entity.isDefault,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private logContext(method: string): LogContext {
    return {
      module: 'TeamService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  async createOne(values: TeamCreateOneInput): Promise<Team> {
    // Only into an organization where the caller holds team.createOne
    await assertWrite(
      this.teamRepository.manager,
      teamRecipe,
      'createOne',
      values.caller,
      { organizationId: values.organizationId },
    );

    try {
      const saved = await this.teamRepository.save(
        this.teamRepository.create({
          organizationId: values.organizationId,
          name: values.name,
        }),
      );

      this.logger.logWithContext(
        teamLogs.createOneComplete.replace({ id: saved.id }),
        this.logContext('createOne'),
      );

      return this.toTeam(saved);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new OrganizationNotFoundError(values.organizationId);
      }
      throw error;
    }
  }

  /**
   * Create a new organization's "Main" team. Everyone who joins the
   * organization is put on it, and it starts with MEMBER_PERMISSIONS: use
   * Yew Search for yourself, and nothing of anyone else's.
   */
  async createDefaultOne(
    organizationId: string,
    manager: EntityManager,
  ): Promise<Team> {
    const repository = manager.getRepository(TeamEntity);

    const saved = await repository.save(
      repository.create({
        organizationId,
        name: DEFAULT_TEAM_NAME,
        isDefault: true,
      }),
    );
    await this.teamGrantService.createMany(
      saved.id,
      MEMBER_PERMISSIONS,
      manager,
    );

    return this.toTeam(saved);
  }

  /** Create an "Admins" team holding `*`: whoever is on it runs the organization. */
  async createAdminsOne(
    organizationId: string,
    manager: EntityManager,
  ): Promise<Team> {
    const repository = manager.getRepository(TeamEntity);

    const saved = await repository.save(
      repository.create({
        organizationId,
        name: ADMINS_TEAM_NAME,
        isDefault: false,
      }),
    );
    await this.teamGrantService.createMany(saved.id, ['*'], manager);

    return this.toTeam(saved);
  }

  /** A team in the organization holding `*`, or null if there's none. */
  async readAdminsOne(
    organizationId: string,
    manager: EntityManager,
  ): Promise<Team | null> {
    const [row]: { id: string }[] = await manager.query(
      `SELECT team.id FROM team
       JOIN team_grant ON team_grant.team_id = team.id
       WHERE team.organization_id = $1 AND team_grant.permission = '*'
       ORDER BY (team.name = $2) DESC, team.created_at
       LIMIT 1`,
      [organizationId, ADMINS_TEAM_NAME],
    );
    if (!row) {
      return null;
    }
    const entity = await manager
      .getRepository(TeamEntity)
      .findOne({ where: { id: row.id } });
    return entity ? this.toTeam(entity) : null;
  }

  /** The organization's "Main" team, or null if there's no such organization. */
  async readDefaultOne(
    organizationId: string,
    manager: EntityManager,
  ): Promise<Team | null> {
    const entity = await manager
      .getRepository(TeamEntity)
      .findOne({ where: { organizationId, isDefault: true } });

    return entity ? this.toTeam(entity) : null;
  }

  async readMany(
    values: TeamReadManyInput,
  ): Promise<{ total: number; results: Team[] }> {
    const qb = this.teamRepository.createQueryBuilder('team');
    // Only rows in organizations (or teams) where this caller holds the grant
    secure(qb, teamRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);

    if (values.organizationId) {
      qb.andWhere('team.organizationId = :organizationId', {
        organizationId: values.organizationId,
      });
    }

    qb.orderBy('team.isDefault', 'DESC');
    qb.addOrderBy('team.name', 'ASC');
    qb.addOrderBy('team.id', 'ASC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      teamLogs.readManyComplete.replace({ total }),
      this.logContext('readMany'),
    );

    return {
      total,
      results: entities.map((entity) => this.toTeam(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<Team> {
    return this.toTeam(await this.findOne(caller, id, 'readOne'));
  }

  async updateOne(values: TeamUpdateOneInput): Promise<Team> {
    const entity = await this.findOne(values.caller, values.id, 'updateOne');

    entity.name = values.name;

    const saved = await this.teamRepository.save(entity);

    this.logger.logWithContext(
      teamLogs.updateOneComplete.replace({ id: saved.id }),
      this.logContext('updateOne'),
    );

    return this.toTeam(saved);
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOne(caller, id, 'deleteOne');

    if (entity.isDefault) {
      throw new TeamDefaultDeleteError(id);
    }

    // Refused if it was the last team holding `*` with anyone on it
    await this.teamRepository.manager.transaction(async (manager) => {
      await manager.getRepository(TeamEntity).delete({ id });
      await assertOrganizationHasAdmin(manager, entity.organizationId);
    });

    this.logger.logWithContext(
      teamLogs.deleteOneComplete.replace({ id }),
      this.logContext('deleteOne'),
    );
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // one in another organization is "not found"
  private async findOne(
    caller: Caller,
    id: string,
    method: 'readOne' | 'updateOne' | 'deleteOne',
  ): Promise<TeamEntity> {
    const entity = await secure(
      this.teamRepository
        .createQueryBuilder('team')
        .where('team.id = :id', { id }),
      teamRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        teamLogs.notFoundError.replace({ id }),
        '',
        this.logContext('findOne'),
      );
      throw new TeamNotFoundError(id);
    }

    return entity;
  }
}
