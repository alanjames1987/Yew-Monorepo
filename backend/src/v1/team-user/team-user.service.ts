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

import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../../common/database/postgres-error';

import { TeamEntity } from '../team/entities/team.entity';
import { TeamNotFoundError } from '../team/team.error';

import {
  TeamUserAlreadyExistsError,
  TeamUserNotFoundError,
  TeamUserNotInOrganizationError,
} from './team-user.error';

import { TeamUserEntity } from './entities/team-user.entity';

import { teamUserLogs } from './team-user.log';
import { Caller } from '../../common/permission/caller';
import { secure, assertWrite } from '../../common/permission/secure';
import { teamUserRecipe } from './team-user.permission';
import { assertOrganizationHasAdmin } from '../../common/permission/admins';

// Domain types

export interface TeamUser {
  id: string;
  organizationId: string;
  teamId: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TeamUserCreateOneInput {
  caller: Caller;
  teamId: string;
  userId: string;
}

export interface TeamUserReadManyInput extends BaseReadManyInput {
  caller: Caller;
  organizationId?: string;
  teamId?: string;
  userId?: string;
}

// Service

@Injectable()
export class TeamUserService {
  constructor(
    @InjectRepository(TeamUserEntity)
    private readonly teamUserRepository: Repository<TeamUserEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toTeamUser(entity: TeamUserEntity): TeamUser {
    return {
      id: entity.id,
      organizationId: entity.organizationId,
      teamId: entity.teamId,
      userId: entity.userId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private logContext(method: string): LogContext {
    return {
      module: 'TeamUserService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  /**
   * Put a person on a team. They have to be in the team's organization
   * already, which the database enforces.
   * @param manager - the caller's transaction, if there is one
   */
  async createOne(
    values: TeamUserCreateOneInput,
    manager: EntityManager = this.teamUserRepository.manager,
  ): Promise<TeamUser> {
    const team = await manager
      .getRepository(TeamEntity)
      .findOne({ where: { id: values.teamId } });

    if (!team) {
      throw new TeamNotFoundError(values.teamId);
    }

    // Only onto a team in an organization where the caller holds
    // teamUser.createOne
    await assertWrite(manager, teamUserRecipe, 'createOne', values.caller, {
      organizationId: team.organizationId,
    });

    const repository = manager.getRepository(TeamUserEntity);

    try {
      const saved = await repository.save(
        repository.create({
          organizationId: team.organizationId,
          teamId: team.id,
          userId: values.userId,
        }),
      );

      this.logger.logWithContext(
        teamUserLogs.createOneComplete.replace({ id: saved.id }),
        this.logContext('createOne'),
      );

      return this.toTeamUser(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new TeamUserAlreadyExistsError();
      }
      if (isForeignKeyViolation(error)) {
        throw new TeamUserNotInOrganizationError();
      }
      throw error;
    }
  }

  async readMany(
    values: TeamUserReadManyInput,
  ): Promise<{ total: number; results: TeamUser[] }> {
    const qb = this.teamUserRepository.createQueryBuilder('teamUser');
    // Only rows in organizations (or teams) where this caller holds the grant
    secure(qb, teamUserRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);

    if (values.organizationId) {
      qb.andWhere('teamUser.organizationId = :organizationId', {
        organizationId: values.organizationId,
      });
    }

    if (values.teamId) {
      qb.andWhere('teamUser.teamId = :teamId', { teamId: values.teamId });
    }

    if (values.userId) {
      qb.andWhere('teamUser.userId = :userId', { userId: values.userId });
    }

    qb.orderBy('teamUser.createdAt', 'DESC');
    qb.addOrderBy('teamUser.id', 'ASC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      teamUserLogs.readManyComplete.replace({ total }),
      this.logContext('readMany'),
    );

    return {
      total,
      results: entities.map((entity) => this.toTeamUser(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<TeamUser> {
    return this.toTeamUser(await this.findOne(caller, id, 'readOne'));
  }

  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOne(caller, id, 'deleteOne');

    // Refused if it was the last person on a team holding `*`
    await this.teamUserRepository.manager.transaction(async (manager) => {
      await manager.getRepository(TeamUserEntity).delete({ id });
      await assertOrganizationHasAdmin(manager, entity.organizationId);
    });

    this.logger.logWithContext(
      teamUserLogs.deleteOneComplete.replace({ id }),
      this.logContext('deleteOne'),
    );
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // one in another organization is "not found"
  private async findOne(
    caller: Caller,
    id: string,
    method: 'readOne' | 'deleteOne',
  ): Promise<TeamUserEntity> {
    const entity = await secure(
      this.teamUserRepository
        .createQueryBuilder('teamUser')
        .where('teamUser.id = :id', { id }),
      teamUserRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        teamUserLogs.notFoundError.replace({ id }),
        '',
        this.logContext('findOne'),
      );
      throw new TeamUserNotFoundError(id);
    }

    return entity;
  }
}
