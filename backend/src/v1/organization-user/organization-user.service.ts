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

import { TeamService } from '../team/team.service';
import { TeamUserService } from '../team-user/team-user.service';
import { UserEntity } from '../user/entities/user.entity';

import {
  OrganizationUserAlreadyExistsError,
  OrganizationUserInvalidError,
  OrganizationUserNoOrganizationError,
  OrganizationUserNotFoundError,
  OrganizationUserOwnerError,
} from './organization-user.error';

import { OrganizationUserEntity } from './entities/organization-user.entity';
import { OrganizationEntity } from '../organization/entities/organization.entity';

import { organizationUserLogs } from './organization-user.log';
import { OrganizationGrantService } from '../organization-grant/organization-grant.service';
import { TeamUserIntegrationService } from '../team-user-integration/team-user-integration.service';
import { Caller, systemCaller } from '../../common/permission/caller';
import { secure, assertWrite } from '../../common/permission/secure';
import { organizationUserRecipe } from './organization-user.permission';

// Domain types

export interface OrganizationUser {
  id: string;
  organizationId: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationUserCreateOneInput {
  caller: Caller;
  organizationId: string;
  userId: string;
}

export interface OrganizationUserReadManyInput extends BaseReadManyInput {
  caller: Caller;
  organizationId?: string;
  userId?: string;
}

// Service

const ADD_TO_MAIN_TEAM = systemCaller(
  'OrganizationUserService, putting a new member on the Main team',
);

@Injectable()
export class OrganizationUserService {
  constructor(
    @InjectRepository(OrganizationUserEntity)
    private readonly organizationUserRepository: Repository<OrganizationUserEntity>,
    private readonly teamService: TeamService,
    private readonly teamUserService: TeamUserService,
    private readonly teamUserIntegrationService: TeamUserIntegrationService,
    private readonly organizationGrantService: OrganizationGrantService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toOrganizationUser(entity: OrganizationUserEntity): OrganizationUser {
    return {
      id: entity.id,
      organizationId: entity.organizationId,
      userId: entity.userId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private logContext(method: string): LogContext {
    return {
      module: 'OrganizationUserService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  /**
   * Add a person to an organization, and to its "Main" team.
   * @param manager - the caller's transaction, if there is one
   */
  async createOne(
    values: OrganizationUserCreateOneInput,
    manager?: EntityManager,
  ): Promise<OrganizationUser> {
    if (!manager) {
      return this.organizationUserRepository.manager.transaction(
        (transaction) => this.createOne(values, transaction),
      );
    }

    const { organizationId, userId } = values;

    // Only into an organization where the caller holds organizationUser.createOne
    await assertWrite(
      manager,
      organizationUserRecipe,
      'createOne',
      values.caller,
      { organizationId },
    );

    // Read-only. Accounts are soft-deleted, so the foreign key alone would
    // accept a deleted one. UserService can't be used here: it depends on
    // this service.
    const userExists = await manager
      .getRepository(UserEntity)
      .exists({ where: { id: userId } });

    const defaultTeam = await this.teamService.readDefaultOne(
      organizationId,
      manager,
    );

    if (!userExists || !defaultTeam) {
      throw new OrganizationUserInvalidError();
    }

    const repository = manager.getRepository(OrganizationUserEntity);

    let saved: OrganizationUserEntity;
    try {
      saved = await repository.save(
        repository.create({ organizationId, userId }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new OrganizationUserAlreadyExistsError();
      }
      throw error;
    }

    // Everyone in an organization is on its Main team; adding them to the
    // organization is the permission that counts
    await this.teamUserService.createOne(
      { caller: ADD_TO_MAIN_TEAM, teamId: defaultTeam.id, userId },
      manager,
    );

    this.logger.logWithContext(
      organizationUserLogs.createOneComplete.replace({ id: saved.id }),
      this.logContext('createOne'),
    );

    return this.toOrganizationUser(saved);
  }

  async readMany(
    values: OrganizationUserReadManyInput,
  ): Promise<{ total: number; results: OrganizationUser[] }> {
    const qb =
      this.organizationUserRepository.createQueryBuilder('organizationUser');
    // Only rows in organizations (or teams) where this caller holds the grant
    secure(qb, organizationUserRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);

    if (values.organizationId) {
      qb.andWhere('organizationUser.organizationId = :organizationId', {
        organizationId: values.organizationId,
      });
    }

    if (values.userId) {
      qb.andWhere('organizationUser.userId = :userId', {
        userId: values.userId,
      });
    }

    qb.orderBy('organizationUser.createdAt', 'DESC');
    qb.addOrderBy('organizationUser.id', 'ASC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      organizationUserLogs.readManyComplete.replace({ total }),
      this.logContext('readMany'),
    );

    return {
      total,
      results: entities.map((entity) => this.toOrganizationUser(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<OrganizationUser> {
    return this.toOrganizationUser(await this.findOne(caller, id, 'readOne'));
  }

  /**
   * Remove someone from an organization, and so from its teams. Refused for
   * the owner, who must transfer ownership first (Trello KN5RHk0D). The
   * database refuses it too, which also covers a transfer to them happening
   * at the same moment.
   * @throws {OrganizationUserOwnerError} When they own the organization
   */
  async deleteOne(caller: Caller, id: string): Promise<void> {
    const entity = await this.findOne(caller, id, 'deleteOne');

    const organization = await this.organizationUserRepository.manager
      .getRepository(OrganizationEntity)
      .findOne({ where: { id: entity.organizationId } });
    if (organization?.ownerUserId === entity.userId) {
      this.logOwnerError(id);
      throw new OrganizationUserOwnerError();
    }

    try {
      await this.organizationUserRepository.manager.transaction(
        async (manager) => {
          // Their integrations stop being shared with its teams
          await this.teamUserIntegrationService.deleteManyForUserInOrganization(
            entity.userId,
            entity.organizationId,
            manager,
          );
          // Their grants end, kept as history (Trello pdbQfza6)
          await this.organizationGrantService.deleteManyForUserInOrganization(
            entity.userId,
            entity.organizationId,
            caller.kind === 'user' ? caller.userId : null,
            manager,
          );
          await manager.getRepository(OrganizationUserEntity).delete({ id });
        },
      );
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        this.logOwnerError(id);
        throw new OrganizationUserOwnerError();
      }
      throw error;
    }

    this.logger.logWithContext(
      organizationUserLogs.deleteOneComplete.replace({ id }),
      this.logContext('deleteOne'),
    );
  }

  private logOwnerError(id: string): void {
    this.logger.errorWithContext(
      organizationUserLogs.ownerError.replace({ id }),
      '',
      this.logContext('deleteOne'),
    );
  }

  /**
   * The organization a person's requests act on: the default organization,
   * as long as they are in it. There is no way to pick another one yet; that
   * comes with permissions (Trello yZHpHevi).
   * @throws {OrganizationUserNoOrganizationError} When they aren't in it
   */
  async readOrganizationIdForUser(userId: string): Promise<string> {
    const row = await this.organizationUserRepository
      .createQueryBuilder('organization_user')
      .innerJoin(
        'organization',
        'organization',
        'organization.id = organization_user.organization_id AND organization.is_default',
      )
      .select('organization_user.organization_id', 'organizationId')
      .where('organization_user.user_id = :userId', { userId })
      .getRawOne<{ organizationId: string }>();

    if (!row) {
      throw new OrganizationUserNoOrganizationError();
    }

    return row.organizationId;
  }

  /**
   * Everyone in the caller's organization, the caller included. Integrations
   * and their content belong to users, so this is how members reach each
   * other's: through current membership, not a stored organization id.
   * Throws OrganizationUserNoOrganizationError (403) for someone outside it.
   */
  async readMemberUserIdsForUser(userId: string): Promise<string[]> {
    const organizationId = await this.readOrganizationIdForUser(userId);
    const rows = await this.organizationUserRepository.find({
      select: { userId: true },
      where: { organizationId },
    });
    return rows.map((row) => row.userId);
  }

  /**
   * Remove a deleted account from every organization. Accounts are
   * soft-deleted, so the foreign key cascade never fires for them.
   */
  async deleteManyByUserId(userId: string): Promise<void> {
    await this.organizationUserRepository.delete({ userId });

    this.logger.logWithContext(
      organizationUserLogs.deleteManyByUserIdComplete.replace({ userId }),
      this.logContext('deleteManyByUserId'),
    );
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // one in another organization is "not found"
  private async findOne(
    caller: Caller,
    id: string,
    method: 'readOne' | 'deleteOne',
  ): Promise<OrganizationUserEntity> {
    const entity = await secure(
      this.organizationUserRepository
        .createQueryBuilder('organizationUser')
        .where('organizationUser.id = :id', { id }),
      organizationUserRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        organizationUserLogs.notFoundError.replace({ id }),
        '',
        this.logContext('findOne'),
      );
      throw new OrganizationUserNotFoundError(id);
    }

    return entity;
  }
}
