import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Repository } from 'typeorm';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { actingUserId, Caller } from '../../common/permission/caller';
import {
  reachableOrganizationIds,
  secure,
} from '../../common/permission/secure';
import { MEMBER_PERMISSIONS, PERMISSIONS } from '../permission/permission.list';

import { OrganizationGrantEntity } from './entities/organization-grant.entity';
import { organizationGrantRecipe } from './organization-grant.permission';
import {
  OrganizationGrantNotFoundError,
  OrganizationGrantOwnerError,
} from './organization-grant.error';
import { organizationGrantLogs } from './organization-grant.log';
import { assertCanChangeGrants } from './organization-grant.rules';

export interface OrganizationGrants {
  organizationId: string;
  userId: string;
  // Their grants, without the baseline
  results: string[];
  // Whether they own the organization, and so hold `*` regardless
  isOwner: boolean;
}

export interface OrganizationGrantUpdateManyInput {
  caller: Caller;
  organizationId: string;
  userId: string;
  // Every permission they should be granted; the rest are taken away.
  // Baseline permissions are ignored: every member holds them already.
  permissions: string[];
}

// Service

@Injectable()
export class OrganizationGrantService {
  constructor(
    @InjectRepository(OrganizationGrantEntity)
    private readonly organizationGrantRepository: Repository<OrganizationGrantEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private logContext(method: string): LogContext {
    return {
      module: 'OrganizationGrantService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  // Whether they own the organization. Refused as "not found" when the
  // caller doesn't hold the permission there, or they aren't a member.
  private async memberOf(
    caller: Caller,
    organizationId: string,
    userId: string,
    permission: string,
    manager: EntityManager,
  ): Promise<{ isOwner: boolean }> {
    if (
      caller.kind === 'user' &&
      !reachableOrganizationIds(caller, permission).includes(organizationId)
    ) {
      throw new OrganizationGrantNotFoundError(organizationId, userId);
    }
    const [member]: { is_owner: boolean }[] = await manager.query(
      `SELECT organization.owner_user_id = organization_user.user_id AS is_owner
       FROM organization_user
       JOIN organization ON organization.id = organization_user.organization_id
       WHERE organization_user.organization_id = $1
         AND organization_user.user_id = $2`,
      [organizationId, userId],
    );
    if (!member) {
      throw new OrganizationGrantNotFoundError(organizationId, userId);
    }
    return { isOwner: member.is_owner };
  }

  // Someone's grants that are held now, through the recipe
  private async current(
    caller: Caller,
    method: 'readMany' | 'updateMany',
    organizationId: string,
    userId: string,
    manager: EntityManager,
  ): Promise<OrganizationGrantEntity[]> {
    const qb = manager
      .getRepository(OrganizationGrantEntity)
      .createQueryBuilder('organization_grant');
    secure(qb, organizationGrantRecipe, method, caller);
    qb.andWhere('organization_grant.organizationId = :organizationId', {
      organizationId,
    });
    qb.andWhere('organization_grant.userId = :userId', { userId });
    qb.orderBy('organization_grant.permission', 'ASC');
    return qb.getMany();
  }

  /**
   * What someone has been granted in an organization, apart from the
   * baseline every member holds.
   * @throws {OrganizationGrantNotFoundError} When the organization is out of
   * reach, or they aren't in it
   */
  async readMany(
    caller: Caller,
    organizationId: string,
    userId: string,
  ): Promise<OrganizationGrants> {
    const manager = this.organizationGrantRepository.manager;
    const { isOwner } = await this.memberOf(
      caller,
      organizationId,
      userId,
      'organizationGrant.readMany',
      manager,
    );
    const grants = await this.current(
      caller,
      'readMany',
      organizationId,
      userId,
      manager,
    );
    return {
      organizationId,
      userId,
      results: grants.map((grant) => grant.permission),
      isOwner,
    };
  }

  /**
   * Make someone's grants in an organization exactly `permissions`. Grants
   * taken away are soft-deleted, recording who did it, so the history
   * stays.
   * @throws {OrganizationGrantNotFoundError} When the organization is out of
   * reach, or they aren't in it
   * @throws {OrganizationGrantOwnerError} When they own the organization
   * @throws {OrganizationGrantSelfError} When they are the caller
   * @throws {OrganizationGrantNotHeldError} When it gives a permission the
   * caller doesn't hold
   * @throws {OrganizationGrantAdminError} When it takes `*` away and the
   * caller doesn't hold `*`
   */
  async updateMany(
    values: OrganizationGrantUpdateManyInput,
  ): Promise<OrganizationGrants> {
    const baseline = new Set<string>(MEMBER_PERMISSIONS);
    const wanted = new Set(
      values.permissions.filter((permission) => !baseline.has(permission)),
    );
    const byUserId =
      values.caller.kind === 'user' ? actingUserId(values.caller) : null;
    let added = 0;
    let removed = 0;
    let results: string[] = [];

    await this.organizationGrantRepository.manager.transaction(
      async (manager) => {
        const { isOwner } = await this.memberOf(
          values.caller,
          values.organizationId,
          values.userId,
          'organizationGrant.updateMany',
          manager,
        );
        if (isOwner) {
          throw new OrganizationGrantOwnerError();
        }

        const current = await this.current(
          values.caller,
          'updateMany',
          values.organizationId,
          values.userId,
          manager,
        );
        const repository = manager.getRepository(OrganizationGrantEntity);

        const stale = current.filter((grant) => !wanted.has(grant.permission));
        const have = new Set(current.map((grant) => grant.permission));
        const fresh = [...wanted].filter((permission) => !have.has(permission));

        // The system acts for no one, so only people are limited
        if (values.caller.kind === 'user') {
          assertCanChangeGrants(
            values.caller,
            values.organizationId,
            values.userId,
            fresh,
            stale.map((grant) => grant.permission),
          );
        }

        if (stale.length) {
          await repository.update(
            { id: In(stale.map((grant) => grant.id)) },
            { deletedAt: new Date(), deletedByUserId: byUserId },
          );
        }
        removed = stale.length;

        if (fresh.length) {
          await repository.insert(
            fresh.map((permission) => ({
              organizationId: values.organizationId,
              userId: values.userId,
              permission,
              createdByUserId: byUserId,
            })),
          );
        }
        added = fresh.length;

        // Read back through updateMany, which the caller was just checked
        // for: they may not hold readMany as well
        results = (
          await this.current(
            values.caller,
            'updateMany',
            values.organizationId,
            values.userId,
            manager,
          )
        ).map((grant) => grant.permission);
      },
    );

    this.logger.logWithContext(
      organizationGrantLogs.updateManyComplete.replace({
        userId: values.userId,
        organizationId: values.organizationId,
        added,
        removed,
      }),
      this.logContext('updateMany'),
    );

    return {
      organizationId: values.organizationId,
      userId: values.userId,
      results,
      isOwner: false,
    };
  }

  /**
   * End every grant someone holds in an organization, inside the caller's
   * transaction: for when they're removed from it. Soft-deleted like any
   * other, so the history stays.
   */
  async deleteManyForUserInOrganization(
    userId: string,
    organizationId: string,
    deletedByUserId: string | null,
    manager: EntityManager = this.organizationGrantRepository.manager,
  ): Promise<void> {
    const result = await manager
      .getRepository(OrganizationGrantEntity)
      .update(
        { userId, organizationId, deletedAt: IsNull() },
        { deletedAt: new Date(), deletedByUserId },
      );
    this.logger.logWithContext(
      organizationGrantLogs.deleteManyForUserInOrganizationComplete.replace({
        userId,
        organizationId,
        removed: result.affected ?? 0,
      }),
      this.logContext('deleteManyForUserInOrganization'),
    );
  }

  // Every permission that can be given
  available(): string[] {
    return [...PERMISSIONS];
  }

  // What every member holds without a grant
  baseline(): string[] {
    return [...MEMBER_PERMISSIONS];
  }
}
