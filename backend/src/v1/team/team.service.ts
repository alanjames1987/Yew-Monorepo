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

const DEFAULT_TEAM_NAME = 'Main';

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
  organizationId: string;
  name: string;
}

export interface TeamUpdateOneInput {
  id: string;
  name: string;
}

export interface TeamReadManyInput extends BaseReadManyInput {
  organizationId?: string;
}

// Service

@Injectable()
export class TeamService {
  constructor(
    @InjectRepository(TeamEntity)
    private readonly teamRepository: Repository<TeamEntity>,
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

  /** Create a new organization's "Main" team. */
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

    return this.toTeam(saved);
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

  async readOne(id: string): Promise<Team> {
    return this.toTeam(await this.findOne(id));
  }

  async updateOne(values: TeamUpdateOneInput): Promise<Team> {
    const entity = await this.findOne(values.id);

    entity.name = values.name;

    const saved = await this.teamRepository.save(entity);

    this.logger.logWithContext(
      teamLogs.updateOneComplete.replace({ id: saved.id }),
      this.logContext('updateOne'),
    );

    return this.toTeam(saved);
  }

  async deleteOne(id: string): Promise<void> {
    const entity = await this.findOne(id);

    if (entity.isDefault) {
      throw new TeamDefaultDeleteError(id);
    }

    await this.teamRepository.delete({ id });

    this.logger.logWithContext(
      teamLogs.deleteOneComplete.replace({ id }),
      this.logContext('deleteOne'),
    );
  }

  private async findOne(id: string): Promise<TeamEntity> {
    const entity = await this.teamRepository.findOne({ where: { id } });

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
