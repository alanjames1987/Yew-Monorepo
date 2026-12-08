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
import { TeamUserService } from '../team-user/team-user.service';

import {
  OrganizationFirstOrganizationAlreadyCreatedError,
  OrganizationNotFoundError,
  OrganizationNotOwnerError,
  OrganizationOwnerNotMemberError,
} from './organization.error';

import { OrganizationEntity } from './entities/organization.entity';
import { OrganizationUserEntity } from '../organization-user/entities/organization-user.entity';

import { organizationLogs } from './organization.log';
import { Caller, systemCaller } from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
import { organizationRecipe } from './organization.permission';

const DEFAULT_ORGANIZATION_NAME = 'Default';
const DEFAULT_ORGANIZATION_ADVISORY_LOCK_KEY = 424243;

// Domain types

export interface Organization {
  id: string;
  name: string;
  isDefault: boolean;
  ownerUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationCreateOneInput {
  // the creator, who becomes its first member
  userId: string;
  name: string;
}

export interface OrganizationCreateBootstrapInput {
  // the first account, who becomes its first member
  userId: string;
  name: string;
}

export interface OrganizationBootstrapStatus {
  canCreateFirstOrganization: boolean;
}

export interface OrganizationTransferOneInput {
  id: string;
  // who is asking: only the owner can transfer
  caller: Caller;
  // the new owner, who must already be a member
  ownerUserId: string;
}

export interface OrganizationSetOwnerInput {
  id: string;
  ownerUserId: string;
}

export interface OrganizationUpdateOneInput {
  caller: Caller;
  id: string;
  name: string;
}

export interface OrganizationReadManyInput extends BaseReadManyInput {
  caller: Caller;
}

// Service

// Joins that are part of a bigger operation that was already allowed
const CREATOR_JOINS = systemCaller(
  'OrganizationService, adding the creator to their new organization',
);
const JOIN_DEFAULT = systemCaller(
  'OrganizationService.addUserToDefault, adding a new account',
);
const JOIN_ADMINS = systemCaller(
  "OrganizationService, putting an organization's creator or recovered owner on its Admins team",
);
const SET_OWNER = systemCaller(
  'the organization:set-owner command, adding the new owner first',
);

@Injectable()
export class OrganizationService {
  constructor(
    @InjectRepository(OrganizationEntity)
    private readonly organizationRepository: Repository<OrganizationEntity>,
    private readonly organizationUserService: OrganizationUserService,
    private readonly teamService: TeamService,
    private readonly teamUserService: TeamUserService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toOrganization(entity: OrganizationEntity): Organization {
    return {
      id: entity.id,
      name: entity.name,
      isDefault: entity.isDefault,
      ownerUserId: entity.ownerUserId,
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
   * Create an organization together with its "Main" and "Admins" teams, and
   * add the creator to both, so they can do everything (`*`) in it.
   */
  async createOne(values: OrganizationCreateOneInput): Promise<Organization> {
    const entity = await this.organizationRepository.manager.transaction(
      async (manager) => {
        const saved = await this.insertWithMainTeam(
          { name: values.name, isDefault: false, ownerUserId: values.userId },
          manager,
        );

        await this.organizationUserService.createOne(
          {
            caller: CREATOR_JOINS,
            organizationId: saved.id,
            userId: values.userId,
          },
          manager,
        );

        // The creator runs it, from its Admins team
        await this.joinAdmins(saved.id, values.userId, manager);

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
   * First run: the first account creates the first organization, as the
   * default one, with its "Main" and "Admins" teams, and joins both. Refused once
   * any organization exists. Shares the lock that creating the default
   * organization takes, so the two can't both create one.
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

        const saved = await this.insertWithMainTeam(
          { name: values.name, isDefault: true, ownerUserId: values.userId },
          manager,
        );

        await this.organizationUserService.createOne(
          {
            caller: CREATOR_JOINS,
            organizationId: saved.id,
            userId: values.userId,
          },
          manager,
        );
        await this.joinAdmins(saved.id, values.userId, manager);

        return saved;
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
   * Add a newly created account to the default organization (and so to its
   * "Main" team), in the same transaction that creates the account. The very
   * first account on an installation creates that organization.
   */
  async addUserToDefault(
    userId: string,
    manager: EntityManager,
  ): Promise<void> {
    const { organization, created } = await this.getOrCreateDefault(
      userId,
      manager,
    );

    await this.organizationUserService.createOne(
      { caller: JOIN_DEFAULT, organizationId: organization.id, userId },
      manager,
    );

    // The account that created it runs it
    if (created) {
      await this.joinAdmins(organization.id, userId, manager);
    }
  }

  /**
   * Put someone on the organization's Admins team (any team holding `*`),
   * creating one if there's none. They must already be a member.
   */
  private async joinAdmins(
    organizationId: string,
    userId: string,
    manager: EntityManager,
  ): Promise<void> {
    const admins =
      (await this.teamService.readAdminsOne(organizationId, manager)) ??
      (await this.teamService.createAdminsOne(organizationId, manager));
    const [already] = await manager.query(
      'SELECT 1 FROM team_user WHERE team_id = $1 AND user_id = $2',
      [admins.id, userId],
    );
    if (!already) {
      await this.teamUserService.createOne(
        { caller: JOIN_ADMINS, teamId: admins.id, userId },
        manager,
      );
    }
  }

  // Creating it makes the account being added its owner
  private async getOrCreateDefault(
    userId: string,
    manager: EntityManager,
  ): Promise<{ organization: OrganizationEntity; created: boolean }> {
    const repository = manager.getRepository(OrganizationEntity);
    const where = { isDefault: true };

    const existing = await repository.findOne({ where });
    if (existing) {
      return { organization: existing, created: false };
    }

    // Two first accounts at once must not both create it: wait for the lock,
    // then look again.
    await manager.query('SELECT pg_advisory_xact_lock($1)', [
      DEFAULT_ORGANIZATION_ADVISORY_LOCK_KEY,
    ]);

    const createdMeanwhile = await repository.findOne({ where });
    if (createdMeanwhile) {
      return { organization: createdMeanwhile, created: false };
    }

    const created = await this.insertWithMainTeam(
      { name: DEFAULT_ORGANIZATION_NAME, isDefault: true, ownerUserId: userId },
      manager,
    );

    this.logger.logWithContext(
      organizationLogs.defaultCreated.replace({ id: created.id }),
      this.logContext('getOrCreateDefault'),
    );

    return { organization: created, created: true };
  }

  // The owner's membership has to be added in the same transaction: the
  // foreign key that requires it is checked when the transaction commits
  private async insertWithMainTeam(
    values: { name: string; isDefault: boolean; ownerUserId: string },
    manager: EntityManager,
  ): Promise<OrganizationEntity> {
    const repository = manager.getRepository(OrganizationEntity);
    const saved = await repository.save(repository.create(values));

    await this.teamService.createDefaultOne(saved.id, manager);
    await this.teamService.createAdminsOne(saved.id, manager);

    return saved;
  }

  // How many organizations the user owns
  async countOwnedBy(userId: string): Promise<number> {
    return this.organizationRepository.count({
      where: { ownerUserId: userId },
    });
  }

  async readMany(
    values: OrganizationReadManyInput,
  ): Promise<{ total: number; results: Organization[] }> {
    const qb = this.organizationRepository.createQueryBuilder('organization');
    // Only rows in organizations (or teams) where this caller holds the grant
    secure(qb, organizationRecipe, 'readMany', values.caller);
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

  async readOne(caller: Caller, id: string): Promise<Organization> {
    return this.toOrganization(await this.findOne(caller, id, 'readOne'));
  }

  async updateOne(values: OrganizationUpdateOneInput): Promise<Organization> {
    const entity = await this.findOne(values.caller, values.id, 'updateOne');

    entity.name = values.name;

    const saved = await this.organizationRepository.save(entity);

    this.logger.logWithContext(
      organizationLogs.updateOneComplete.replace({ id: saved.id }),
      this.logContext('updateOne'),
    );

    return this.toOrganization(saved);
  }

  /**
   * Hand the organization to another member (Trello KN5RHk0D). Only the
   * owner can. Ownership gives no permissions of its own, so the new owner
   * is put on the Admins team; the old one stays on the teams they're on.
   * @throws {OrganizationNotOwnerError} When the caller isn't the owner
   * @throws {OrganizationOwnerNotMemberError} When the new owner isn't in it
   */
  async transferOne(
    values: OrganizationTransferOneInput,
  ): Promise<Organization> {
    const saved = await this.organizationRepository.manager.transaction(
      async (manager) => {
        const repository = manager.getRepository(OrganizationEntity);
        // `own`: only found when the caller owns it
        const entity = await secure(
          repository
            .createQueryBuilder('organization')
            .setLock('pessimistic_write')
            .where('organization.id = :id', { id: values.id }),
          organizationRecipe,
          'transferOne',
          values.caller,
        ).getOne();
        if (!entity) {
          // A member who isn't the owner is told why; anyone else gets
          // "not found"
          const isMember =
            values.caller.kind === 'user' &&
            (await manager.getRepository(OrganizationUserEntity).exists({
              where: {
                organizationId: values.id,
                userId: values.caller.userId,
              },
            }));
          if (isMember) {
            throw new OrganizationNotOwnerError();
          }
          throw new OrganizationNotFoundError(values.id);
        }

        const isMember = await manager
          .getRepository(OrganizationUserEntity)
          .exists({
            where: { organizationId: values.id, userId: values.ownerUserId },
          });
        if (!isMember) {
          throw new OrganizationOwnerNotMemberError();
        }

        entity.ownerUserId = values.ownerUserId;
        const saved = await repository.save(entity);
        await this.joinAdmins(values.id, values.ownerUserId, manager);
        return saved;
      },
    );

    this.logger.logWithContext(
      organizationLogs.transferOneComplete.replace({
        id: saved.id,
        userId: saved.ownerUserId,
      }),
      this.logContext('transferOne'),
    );

    return this.toOrganization(saved);
  }

  /**
   * Recovery only, from the server's CLI (organization:set-owner): make an
   * account the owner without the current owner, adding them as a member
   * first if needed. The API's transfer is owner-only.
   */
  async setOwner(values: OrganizationSetOwnerInput): Promise<Organization> {
    const saved = await this.organizationRepository.manager.transaction(
      async (manager) => {
        const repository = manager.getRepository(OrganizationEntity);
        const entity = await repository
          .createQueryBuilder('organization')
          .setLock('pessimistic_write')
          .where('organization.id = :id', { id: values.id })
          .getOne();
        if (!entity) {
          throw new OrganizationNotFoundError(values.id);
        }

        const isMember = await manager
          .getRepository(OrganizationUserEntity)
          .exists({
            where: { organizationId: values.id, userId: values.ownerUserId },
          });
        if (!isMember) {
          await this.organizationUserService.createOne(
            {
              caller: SET_OWNER,
              organizationId: values.id,
              userId: values.ownerUserId,
            },
            manager,
          );
        }

        // Recovery means being able to run it again
        await this.joinAdmins(values.id, values.ownerUserId, manager);

        entity.ownerUserId = values.ownerUserId;
        return repository.save(entity);
      },
    );

    this.logger.logWithContext(
      organizationLogs.setOwnerComplete.replace({
        id: saved.id,
        userId: saved.ownerUserId,
      }),
      this.logContext('setOwner'),
    );

    return this.toOrganization(saved);
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // one in another organization is "not found"
  private async findOne(
    caller: Caller,
    id: string,
    method: 'readOne' | 'updateOne',
  ): Promise<OrganizationEntity> {
    const entity = await secure(
      this.organizationRepository
        .createQueryBuilder('organization')
        .where('organization.id = :id', { id }),
      organizationRecipe,
      method,
      caller,
    ).getOne();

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
