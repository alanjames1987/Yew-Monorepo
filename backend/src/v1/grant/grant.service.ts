import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, SelectQueryBuilder } from 'typeorm';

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
import {
  Caller,
  CallerGrant,
  UserCaller,
  loadCaller,
} from '../../common/permission/caller';
import {
  reachableOrganizationIds,
  reachableUserIds,
  secure,
} from '../../common/permission/secure';
import { Recipe } from '../../common/permission/recipe';
import { grantRecipe } from './grant.permission';
import { GrantNotMemberError, GrantPlaceNotFoundError } from './grant.error';
import { PERMISSIONS } from '../permission/permission.list';

import { userIntegrationRecipe } from '../user-integration/user-integration.permission';
import { userIntegrationContentRecipe } from '../user-integration-content/user-integration-content.permission';
import { searchRecipe } from '../search/search.permission';
import { searchQueryRecipe } from '../search/search-query.permission';
import { apiKeyRecipe } from '../api-key/api-key.permission';
import { userSessionRecipe } from '../user-session/user-session.permission';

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

// One organization, or one team: where a set of grants applies
export interface GrantPlace {
  organizationId?: string;
  teamId?: string;
}

export interface GrantUpdateManyInput extends GrantPlace {
  caller: Caller;
  userId: string;
  // Every permission the user should hold there; the rest are removed
  permissions: string[];
}

// What a user's grants let them reach, for the permissions screen
export interface GrantReach {
  // Things people own: whose rows the user reaches
  people: { key: string; label: string; userIds: string[] }[];
  // Things the organization owns: whether the user can use or change them
  // in the place's organization
  organization: {
    key: string;
    label: string;
    canRead: boolean;
    canUpdate: boolean;
  }[];
}

const PEOPLE_REACH: {
  key: string;
  label: string;
  recipe: Recipe<any, any>;
  method: string;
}[] = [
  {
    key: 'userIntegration',
    label: 'Integrations',
    recipe: userIntegrationRecipe,
    method: 'readMany',
  },
  {
    key: 'userIntegrationContent',
    label: 'Synced content',
    recipe: userIntegrationContentRecipe,
    method: 'readMany',
  },
  {
    key: 'search',
    label: 'Search',
    recipe: searchRecipe,
    method: 'search',
  },
  {
    key: 'searchRag',
    label: 'Summaries',
    recipe: searchRecipe,
    method: 'searchForRag',
  },
  {
    key: 'searchQuery',
    label: 'Search history',
    recipe: searchQueryRecipe,
    method: 'readMany',
  },
  {
    key: 'apiKey',
    label: 'API keys',
    recipe: apiKeyRecipe,
    method: 'readMany',
  },
  {
    key: 'userSession',
    label: 'Sessions',
    recipe: userSessionRecipe,
    method: 'readMany',
  },
];

const ORGANIZATION_REACH: { key: string; label: string }[] = [
  { key: 'embeddingConfig', label: 'Embedding configs' },
  { key: 'ragConfig', label: 'Summary configs' },
  { key: 'agentConfig', label: 'Agent configs' },
  { key: 'rerankConfig', label: 'Rerank configs' },
  { key: 'citationConfig', label: 'Citation configs' },
];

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

  // The organization a place is in, or GrantPlaceNotFoundError
  private async organizationOf(place: GrantPlace): Promise<string> {
    const manager = this.grantRepository.manager;
    const rows: { id: string }[] = place.teamId
      ? await manager.query(
          'SELECT organization_id AS id FROM team WHERE id = $1',
          [place.teamId],
        )
      : await manager.query('SELECT id FROM organization WHERE id = $1', [
          place.organizationId,
        ]);
    if (!rows.length) {
      throw new GrantPlaceNotFoundError();
    }
    return rows[0].id;
  }

  // Refuses (as "not found") a place whose organization the caller doesn't
  // hold the permission in
  private async assertPlace(
    caller: Caller,
    place: GrantPlace,
    permission: string,
  ): Promise<string> {
    const organizationId = await this.organizationOf(place);
    if (caller.kind === 'user') {
      const reachable = await reachableOrganizationIds(
        this.grantRepository.manager,
        caller,
        permission,
      );
      if (!reachable.includes(organizationId)) {
        throw new GrantPlaceNotFoundError();
      }
    }
    return organizationId;
  }

  private wherePlace(qb: SelectQueryBuilder<GrantEntity>, place: GrantPlace) {
    return place.teamId
      ? qb.andWhere('grant.teamId = :teamId', { teamId: place.teamId })
      : qb.andWhere('grant.organizationId = :organizationId', {
          organizationId: place.organizationId,
        });
  }

  // Every grant in one organization (not its teams) or on one team, for
  // everyone there
  async readMany(caller: Caller, place: GrantPlace): Promise<Grant[]> {
    await this.assertPlace(caller, place, 'grant.readMany');
    const qb = this.grantRepository.createQueryBuilder('grant');
    secure(qb, grantRecipe, 'readMany', caller);
    this.wherePlace(qb, place);
    qb.orderBy('grant.permission', 'ASC');
    const entities = await qb.getMany();
    return entities.map((entity) => this.toGrant(entity));
  }

  // Makes a user's grants in one place exactly `permissions`. There is no
  // check that the caller holds what they give (Trello 8rgMr2wW).
  async updateMany(values: GrantUpdateManyInput): Promise<Grant[]> {
    await this.assertPlace(values.caller, values, 'grant.updateMany');
    const manager = this.grantRepository.manager;

    const member: unknown[] = values.teamId
      ? await manager.query(
          'SELECT 1 FROM team_user WHERE team_id = $1 AND user_id = $2',
          [values.teamId, values.userId],
        )
      : await manager.query(
          'SELECT 1 FROM organization_user WHERE organization_id = $1 AND user_id = $2',
          [values.organizationId, values.userId],
        );
    if (!member.length) {
      throw new GrantNotMemberError();
    }

    const wanted = new Set(values.permissions);
    let added = 0;
    let removed = 0;

    await manager.transaction(async (transaction) => {
      const repository = transaction.getRepository(GrantEntity);
      const qb = repository.createQueryBuilder('grant');
      secure(qb, grantRecipe, 'updateMany', values.caller);
      this.wherePlace(qb, values);
      qb.andWhere('grant.userId = :userId', { userId: values.userId });
      const current = await qb.getMany();

      const stale = current.filter((grant) => !wanted.has(grant.permission));
      if (stale.length) {
        await repository.delete(stale.map((grant) => grant.id));
      }
      removed = stale.length;

      const have = new Set(current.map((grant) => grant.permission));
      for (const permission of wanted) {
        if (!have.has(permission)) {
          await this.createOne(
            {
              userId: values.userId,
              organizationId: values.organizationId ?? null,
              teamId: values.teamId ?? null,
              permission,
            },
            transaction,
          );
          added += 1;
        }
      }
    });

    this.logger.logWithContext(
      grantLogs.updateManyComplete.replace({
        userId: values.userId,
        added,
        removed,
      }),
      this.logContext('updateMany'),
    );

    return this.readMany(values.caller, values);
  }

  // What a user would reach if their grants in one place were exactly
  // `permissions` (their grants elsewhere unchanged). Runs the same rules
  // the real queries use.
  async preview(values: GrantUpdateManyInput): Promise<GrantReach> {
    const organizationId = await this.assertPlace(
      values.caller,
      values,
      'grant.readMany',
    );
    const manager = this.grantRepository.manager;
    const loaded = await loadCaller(manager, values.userId);

    const inPlace = (grant: CallerGrant) =>
      values.teamId
        ? grant.teamId === values.teamId
        : grant.organizationId === values.organizationId;
    // The owner's `*` doesn't come from a grant row, so it stays
    const isOwnerStar = (grant: CallerGrant) =>
      grant.permission === '*' &&
      grant.organizationId === organizationId &&
      !values.teamId;
    const owner: { owner_user_id: string }[] = await manager.query(
      'SELECT owner_user_id FROM organization WHERE id = $1',
      [organizationId],
    );
    const isOwner = owner[0]?.owner_user_id === values.userId;

    const target: UserCaller = {
      ...loaded,
      grants: [
        ...loaded.grants.filter(
          (grant) => !inPlace(grant) || (isOwner && isOwnerStar(grant)),
        ),
        ...values.permissions.map((permission) => ({
          permission,
          organizationId: values.teamId
            ? null
            : (values.organizationId ?? null),
          teamId: values.teamId ?? null,
        })),
      ],
    };

    const people = [];
    for (const item of PEOPLE_REACH) {
      people.push({
        key: item.key,
        label: item.label,
        userIds: await reachableUserIds(
          manager,
          target,
          item.recipe,
          item.method,
        ),
      });
    }

    const organization = [];
    for (const item of ORGANIZATION_REACH) {
      const [read, update] = await Promise.all([
        reachableOrganizationIds(manager, target, `${item.key}.readOne`),
        reachableOrganizationIds(manager, target, `${item.key}.updateOne`),
      ]);
      organization.push({
        key: item.key,
        label: item.label,
        canRead: read.includes(organizationId),
        canUpdate: update.includes(organizationId),
      });
    }

    return { people, organization };
  }

  // Every permission that can be granted
  available(): string[] {
    return [...PERMISSIONS];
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
