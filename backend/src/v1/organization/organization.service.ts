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

import { OrganizationUserService } from '../organization-user/organization-user.service';
import { TeamService } from '../team/team.service';
import { GrantService } from '../grant/grant.service';

import {
  OrganizationFirstOrganizationAlreadyCreatedError,
  OrganizationFirstOrganizationMissingError,
  OrganizationNotFoundError,
} from './organization.error';

import { OrganizationEntity } from './entities/organization.entity';

import { organizationLogs } from './organization.log';

const DEFAULT_ORGANIZATION_NAME = 'Default';
const DEFAULT_ORGANIZATION_ADVISORY_LOCK_KEY = 424243;

// Domain types

export interface Organization {
  id: string;
  name: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationCreateOneInput {
  // the creator, who becomes its first member
  userId: string;
  name: string;
}

export interface OrganizationCreateBootstrapInput {
  name: string;
}

export interface OrganizationBootstrapStatus {
  canCreateFirstOrganization: boolean;
}

export interface OrganizationUpdateOneInput {
  id: string;
  name: string;
}

export type OrganizationReadManyInput = BaseReadManyInput;

// Service

@Injectable()
export class OrganizationService {
  constructor(
    @InjectRepository(OrganizationEntity)
    private readonly organizationRepository: Repository<OrganizationEntity>,
    private readonly organizationUserService: OrganizationUserService,
    private readonly teamService: TeamService,
    private readonly grantService: GrantService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toOrganization(entity: OrganizationEntity): Organization {
    return {
      id: entity.id,
      name: entity.name,
      isDefault: entity.isDefault,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private logContext(method: string): LogContext {
    return {
      module: 'OrganizationService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  /**
   * Create an organization together with its "Main" team, add the creator
   * to both, and give them `*` in it.
   */
  async createOne(values: OrganizationCreateOneInput): Promise<Organization> {
    const entity = await this.organizationRepository.manager.transaction(
      async (manager) => {
        const saved = await this.insertWithMainTeam(
          { name: values.name, isDefault: false },
          manager,
        );

        await this.organizationUserService.createOne(
          { organizationId: saved.id, userId: values.userId },
          manager,
        );

        // The creator may do everything in it
        await this.grantService.createOne(
          { organizationId: saved.id, userId: values.userId, permission: '*' },
          manager,
        );

        return saved;
      },
    );

    this.logger.logWithContext(
      organizationLogs.createOneComplete.replace({ id: entity.id }),
      this.logContext('createOne'),
    );

    return this.toOrganization(entity);
  }

  /**
   * First run: create the first organization, as the default one, with its
   * "Main" team. Refused once any organization exists. Shares the lock that
   * creating the default organization takes, so the two can't both create
   * one.
   */
  async createBootstrap(
    values: OrganizationCreateBootstrapInput,
  ): Promise<Organization> {
    const entity = await this.organizationRepository.manager.transaction(
      async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock($1)', [
          DEFAULT_ORGANIZATION_ADVISORY_LOCK_KEY,
        ]);

        const existing = await manager
          .getRepository(OrganizationEntity)
          .count();
        if (existing > 0) {
          throw new OrganizationFirstOrganizationAlreadyCreatedError();
        }

        return this.insertWithMainTeam(
          { name: values.name, isDefault: true },
          manager,
        );
      },
    );

    this.logger.logWithContext(
      organizationLogs.createBootstrapComplete.replace({ id: entity.id }),
      this.logContext('createBootstrap'),
    );

    return this.toOrganization(entity);
  }

  // First run: whether the first organization can still be created
  async readBootstrapStatus(): Promise<OrganizationBootstrapStatus> {
    const count = await this.organizationRepository.count();

    this.logger.logWithContext(
      organizationLogs.readBootstrapStatusComplete.replace({
        count: count.toString(),
      }),
      this.logContext('readBootstrapStatus'),
    );

    return { canCreateFirstOrganization: count === 0 };
  }

  /**
   * First run: add the first account to the first organization (and its
   * "Main" team) and give it `*` there, in the transaction that creates the
   * account. The organization must already exist.
   */
  async addBootstrapUser(
    userId: string,
    manager: EntityManager,
  ): Promise<void> {
    const organization = await manager
      .getRepository(OrganizationEntity)
      .findOne({ where: { isDefault: true } });
    if (!organization) {
      throw new OrganizationFirstOrganizationMissingError();
    }

    await this.organizationUserService.createOne(
      { organizationId: organization.id, userId },
      manager,
    );
    await this.grantService.createOne(
      { organizationId: organization.id, userId, permission: '*' },
      manager,
    );

    this.logger.logWithContext(
      organizationLogs.bootstrapUserAdded.replace({ id: userId }),
      this.logContext('addBootstrapUser'),
    );
  }

  /**
   * Add a newly created account to the default organization (and so to its
   * "Main" team), in the same transaction that creates the account. The very
   * first account on an installation creates that organization.
   */
  async addUserToDefault(
    userId: string,
    manager: EntityManager,
  ): Promise<void> {
    const organization = await this.getOrCreateDefault(manager);

    await this.organizationUserService.createOne(
      { organizationId: organization.id, userId },
      manager,
    );
  }

  private async getOrCreateDefault(
    manager: EntityManager,
  ): Promise<OrganizationEntity> {
    const repository = manager.getRepository(OrganizationEntity);
    const where = { isDefault: true };

    const existing = await repository.findOne({ where });
    if (existing) {
      return existing;
    }

    // Two first accounts at once must not both create it: wait for the lock,
    // then look again.
    await manager.query('SELECT pg_advisory_xact_lock($1)', [
      DEFAULT_ORGANIZATION_ADVISORY_LOCK_KEY,
    ]);

    const createdMeanwhile = await repository.findOne({ where });
    if (createdMeanwhile) {
      return createdMeanwhile;
    }

    const created = await this.insertWithMainTeam(
      { name: DEFAULT_ORGANIZATION_NAME, isDefault: true },
      manager,
    );

    this.logger.logWithContext(
      organizationLogs.defaultCreated.replace({ id: created.id }),
      this.logContext('getOrCreateDefault'),
    );

    return created;
  }

  private async insertWithMainTeam(
    values: { name: string; isDefault: boolean },
    manager: EntityManager,
  ): Promise<OrganizationEntity> {
    const repository = manager.getRepository(OrganizationEntity);
    const saved = await repository.save(repository.create(values));

    await this.teamService.createDefaultOne(saved.id, manager);

    return saved;
  }

  async readMany(
    values: OrganizationReadManyInput,
  ): Promise<{ total: number; results: Organization[] }> {
    const qb = this.organizationRepository.createQueryBuilder('organization');
    applyBaseReadManyFilters(qb, values);

    qb.orderBy('organization.isDefault', 'DESC');
    qb.addOrderBy('organization.name', 'ASC');
    qb.addOrderBy('organization.id', 'ASC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      organizationLogs.readManyComplete.replace({ total }),
      this.logContext('readMany'),
    );

    return {
      total,
      results: entities.map((entity) => this.toOrganization(entity)),
    };
  }

  async readOne(id: string): Promise<Organization> {
    return this.toOrganization(await this.findOne(id));
  }

  async updateOne(values: OrganizationUpdateOneInput): Promise<Organization> {
    const entity = await this.findOne(values.id);

    entity.name = values.name;

    const saved = await this.organizationRepository.save(entity);

    this.logger.logWithContext(
      organizationLogs.updateOneComplete.replace({ id: saved.id }),
      this.logContext('updateOne'),
    );

    return this.toOrganization(saved);
  }

  private async findOne(id: string): Promise<OrganizationEntity> {
    const entity = await this.organizationRepository.findOne({ where: { id } });

    if (!entity) {
      this.logger.errorWithContext(
        organizationLogs.notFoundError.replace({ id }),
        '',
        this.logContext('findOne'),
      );
      throw new OrganizationNotFoundError(id);
    }

    return entity;
  }
}
