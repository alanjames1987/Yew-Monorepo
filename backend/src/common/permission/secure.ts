import { ForbiddenException } from '@nestjs/common';
import { Brackets, EntityManager, SelectQueryBuilder } from 'typeorm';

import { Caller, UserCaller, grantCovers } from './caller';
import { MethodRule, Recipe } from './recipe';

// The one place permission rules are enforced (Trello RF4uCiqn). Services
// hand it their query, their recipe, the method and the caller; it hands
// back the same query, narrowed. Writes go through assertWrite instead,
// since a new row has nothing to filter on.
//

export class SecureRefusedError extends ForbiddenException {
  constructor(reason: string) {
    super(reason);
    this.name = 'secure.refused';
  }
}

let parameterCount = 0;
function parameterName(base: string): string {
  parameterCount += 1;
  return `secure_${base}_${parameterCount}`;
}

function ruleFor(
  recipe: Recipe<any, any>,
  method: string,
): MethodRule<unknown> {
  const rule = (recipe.methods as Record<string, MethodRule<unknown>>)[method];
  if (!rule) {
    throw new Error(`No permission recipe entry for ${method}`);
  }
  return rule;
}

function permissionFor(
  recipe: Recipe<any, any>,
  method: string,
  rule: MethodRule<unknown>,
): string {
  if (!recipe.resource) {
    throw new Error(
      `${method} acts for a caller, but its recipe names no resource`,
    );
  }
  return `${recipe.resource}.${rule.permission ?? method}`;
}

// Where the caller holds a permission: organizations directly, and teams
function scopesHolding(caller: UserCaller, permission: string) {
  const covering = caller.grants.filter((grant) =>
    grantCovers(grant.permission, permission),
  );
  return {
    organizationIds: covering
      .map((grant) => grant.organizationId)
      .filter((id): id is string => id !== null),
    teamIds: covering
      .map((grant) => grant.teamId)
      .filter((id): id is string => id !== null),
  };
}

// Returns true when nothing more needs checking: open methods, internal
// ones and system callers. Throws when a user calls a system-only method.
function isTrusted(rule: MethodRule<unknown>, caller: Caller, method: string) {
  if (rule.open || rule.internal) {
    return true;
  }
  if (caller.kind === 'system') {
    return true;
  }
  if (rule.system) {
    throw new SecureRefusedError(`${method} is only for the system`);
  }
  return false;
}

/**
 * Narrow a query to the rows the caller may touch with this method. Use it
 * on every read, and on the query that finds the row an update or delete
 * changes, so a row outside the caller's reach is simply not found.
 */
export function secure<Entity>(
  qb: SelectQueryBuilder<Entity>,
  recipe: Recipe<Entity, any>,
  method: string,
  caller: Caller,
): SelectQueryBuilder<Entity> {
  const rule = ruleFor(recipe, method);
  if (isTrusted(rule, caller, method)) {
    return qb;
  }
  const user = caller as UserCaller;

  if (rule.own) {
    const own = parameterName('own');
    return qb.andWhere(`${qb.alias}.${rule.own} = :${own}`, {
      [own]: user.userId,
    });
  }

  const permission = permissionFor(recipe, method, rule);

  if (rule.all) {
    const held = scopesHolding(user, permission);
    return held.organizationIds.length || held.teamIds.length
      ? qb
      : qb.andWhere('1 = 0');
  }

  if (!rule.rows) {
    throw new Error(`${method} has no rows rule, so it can't narrow a query`);
  }

  const field = `${qb.alias}.${rule.rows.field}`;
  const conditions: [string, Record<string, unknown>][] = [];

  if (rule.rows.is === 'self') {
    const held = scopesHolding(user, permission);
    if (held.organizationIds.length || held.teamIds.length) {
      const self = parameterName('self');
      conditions.push([`${field} = :${self}`, { [self]: user.userId }]);
    }
  }

  if (rule.rows.is === 'organizations') {
    const held = scopesHolding(user, permission);
    if (held.organizationIds.length) {
      const organizations = parameterName('organizations');
      conditions.push([
        `${field} IN (:...${organizations})`,
        { [organizations]: held.organizationIds },
      ]);
    }
    if (held.teamIds.length) {
      const teams = parameterName('teams');
      conditions.push([
        `${field} IN (SELECT secure_team.organization_id FROM team secure_team WHERE secure_team.id IN (:...${teams}))`,
        { [teams]: held.teamIds },
      ]);
    }
  }

  if (rule.rows.withOthers === 'members') {
    const held = scopesHolding(user, `${permission}.others`);
    if (held.organizationIds.length) {
      const organizations = parameterName('member_organizations');
      conditions.push([
        `${field} IN (SELECT secure_member.user_id FROM organization_user secure_member WHERE secure_member.organization_id IN (:...${organizations}))`,
        { [organizations]: held.organizationIds },
      ]);
    }
    if (held.teamIds.length) {
      const teams = parameterName('member_teams');
      conditions.push([
        `${field} IN (SELECT secure_team_member.user_id FROM team_user secure_team_member WHERE secure_team_member.team_id IN (:...${teams}))`,
        { [teams]: held.teamIds },
      ]);
    }
  }

  if (rule.rows.withOthers === 'organization') {
    const held = scopesHolding(user, `${permission}.others`);
    if (held.teamIds.length) {
      const teams = parameterName('organization_teams');
      conditions.push([
        `${field} IN (SELECT secure_in.user_id FROM organization_user secure_in JOIN team secure_in_team ON secure_in_team.organization_id = secure_in.organization_id WHERE secure_in_team.id IN (:...${teams}))`,
        { [teams]: held.teamIds },
      ]);
    }
  }

  if (rule.rows.withOthers === 'shared') {
    const held = scopesHolding(user, `${permission}.others`);
    if (held.teamIds.length) {
      if (!rule.rows.integration) {
        throw new Error(`${method} shares by integration but names no field`);
      }
      const teams = parameterName('shared_teams');
      conditions.push([
        `${qb.alias}.${rule.rows.integration} IN (SELECT secure_shared.user_integration_id FROM team_user_integration secure_shared WHERE secure_shared.team_id IN (:...${teams}))`,
        { [teams]: held.teamIds },
      ]);
    }
  }

  // Nothing allowed: match no rows rather than every row
  if (conditions.length === 0) {
    return qb.andWhere('1 = 0');
  }

  return qb.andWhere(
    new Brackets((inner) => {
      for (const [sql, parameters] of conditions) {
        inner.orWhere(sql, parameters);
      }
    }),
  );
}

/**
 * Check what a create or update is about to write: owner fields must point
 * at the caller (or an organization they hold the grant in), and foreign
 * keys must point at rows the caller could act on under the other recipe.
 */
export async function assertWrite(
  manager: EntityManager,
  recipe: Recipe<any, any>,
  method: string,
  caller: Caller,
  values: Record<string, unknown>,
): Promise<void> {
  const rule = ruleFor(recipe, method);
  if (isTrusted(rule, caller, method)) {
    return;
  }
  const user = caller as UserCaller;

  if (rule.own) {
    if (rule.own in values && values[rule.own] !== user.userId) {
      throw new SecureRefusedError(`${rule.own} has to be you`);
    }
    return;
  }

  const permission = permissionFor(recipe, method, rule);
  const held = scopesHolding(user, permission);
  if (!held.organizationIds.length && !held.teamIds.length) {
    throw new SecureRefusedError(`Missing the grant ${permission}`);
  }

  // An update may change the field that says who owns the row: the new
  // owner has to be one the caller could reach with this same rule, so a
  // row can't be moved out of the caller's reach (or into someone else's)
  if (rule.rows && rule.rows.field in values) {
    const value = values[rule.rows.field];
    const reachable =
      rule.rows.is === 'self'
        ? await reachableUserIds(manager, user, recipe, method)
        : await reachableOrganizationIds(manager, user, permission);
    if (!reachable.includes(value as string)) {
      throw new SecureRefusedError(
        `${rule.rows.field} has to be someone or somewhere you can reach with ${permission}`,
      );
    }
  }

  for (const [key, subject] of Object.entries(rule.values ?? {})) {
    const value = values[key];
    if (subject === 'self' && value !== user.userId) {
      throw new SecureRefusedError(`${key} has to be you`);
    }
    if (subject === 'organizations') {
      const teamOrganizations: { organization_id: string }[] = held.teamIds
        .length
        ? await manager.query(
            'SELECT organization_id FROM team WHERE id = ANY($1)',
            [held.teamIds],
          )
        : [];
      const allowed = [
        ...held.organizationIds,
        ...teamOrganizations.map((row) => row.organization_id),
      ];
      if (!allowed.includes(value as string)) {
        throw new SecureRefusedError(
          `${key} has to be an organization where you hold ${permission}`,
        );
      }
    }
  }

  for (const [key, reference] of Object.entries(rule.references ?? {})) {
    const id = values[key];
    if (id === undefined || id === null) {
      continue;
    }
    const target = reference.recipe();
    if (!target.entity) {
      throw new Error(`${key} refers to a recipe with no entity`);
    }
    const qb = manager
      .getRepository(target.entity)
      .createQueryBuilder('secure_reference')
      .where('secure_reference.id = :secure_reference_id', {
        secure_reference_id: id,
      });
    secure(qb, target, reference.method, caller);
    if (!(await qb.getExists())) {
      // The same answer whether it doesn't exist or is out of reach
      throw new SecureRefusedError(`${key} was not found`);
    }
  }
}

// The organizations where the caller holds a permission, directly or
// through a grant on one of the organization's teams
export async function reachableOrganizationIds(
  manager: EntityManager,
  caller: UserCaller,
  permission: string,
): Promise<string[]> {
  const held = scopesHolding(caller, permission);
  const teamOrganizations: { organization_id: string }[] = held.teamIds.length
    ? await manager.query(
        'SELECT organization_id FROM team WHERE id = ANY($1)',
        [held.teamIds],
      )
    : [];
  return [
    ...new Set([
      ...held.organizationIds,
      ...teamOrganizations.map((row) => row.organization_id),
    ]),
  ];
}

/**
 * The user ids whose rows a caller reaches with a method whose rule is
 * `rows: { is: 'self' }`: themselves if they hold the grant anywhere, plus
 * everyone their `.others` grants cover. For stores secure() can't narrow
 * with SQL, like OpenSearch, which filter on these ids instead. A system
 * caller is refused: it isn't narrowed, so it has no list.
 */
export async function reachableUserIds(
  manager: EntityManager,
  caller: Caller,
  recipe: Recipe<any, any>,
  method: string,
): Promise<string[]> {
  const rule = ruleFor(recipe, method);
  if (caller.kind === 'system') {
    throw new Error(
      `reachableUserIds is for user callers; ${method} was called by the system`,
    );
  }
  if (!rule.rows || rule.rows.is !== 'self') {
    throw new Error(`${method} doesn't own rows by user, so has no user ids`);
  }
  const permission = permissionFor(recipe, method, rule);
  const ids = new Set<string>();

  const held = scopesHolding(caller, permission);
  if (held.organizationIds.length || held.teamIds.length) {
    ids.add(caller.userId);
  }

  if (rule.rows.withOthers === 'organization') {
    const others = scopesHolding(caller, `${permission}.others`);
    if (others.teamIds.length) {
      const rows: { user_id: string }[] = await manager.query(
        `SELECT organization_user.user_id FROM organization_user
         JOIN team ON team.organization_id = organization_user.organization_id
         WHERE team.id = ANY($1)`,
        [others.teamIds],
      );
      rows.forEach((row) => ids.add(row.user_id));
    }
  }

  if (rule.rows.withOthers === 'members') {
    const others = scopesHolding(caller, `${permission}.others`);
    if (others.organizationIds.length) {
      const rows: { user_id: string }[] = await manager.query(
        'SELECT user_id FROM organization_user WHERE organization_id = ANY($1)',
        [others.organizationIds],
      );
      rows.forEach((row) => ids.add(row.user_id));
    }
    if (others.teamIds.length) {
      const rows: { user_id: string }[] = await manager.query(
        'SELECT user_id FROM team_user WHERE team_id = ANY($1)',
        [others.teamIds],
      );
      rows.forEach((row) => ids.add(row.user_id));
    }
  }

  return [...ids];
}

/**
 * The integration ids whose rows a caller reaches with a method whose rule is
 * `rows: { is: 'self', withOthers: 'shared' }`: their own integrations if
 * they hold the grant, plus every integration shared with a team holding
 * its `.others` form. For OpenSearch, which filters on these ids.
 */
export async function reachableUserIntegrationIds(
  manager: EntityManager,
  caller: Caller,
  recipe: Recipe<any, any>,
  method: string,
): Promise<string[]> {
  const rule = ruleFor(recipe, method);
  if (caller.kind === 'system') {
    throw new Error(
      `reachableUserIntegrationIds is for user callers; ${method} was called by the system`,
    );
  }
  if (!rule.rows || rule.rows.is !== 'self') {
    throw new Error(`${method} doesn't own rows by user`);
  }
  const permission = permissionFor(recipe, method, rule);
  const ids = new Set<string>();

  const held = scopesHolding(caller, permission);
  if (held.organizationIds.length || held.teamIds.length) {
    const rows: { id: string }[] = await manager.query(
      'SELECT id FROM user_integration WHERE user_id = $1 AND deleted_at IS NULL',
      [caller.userId],
    );
    rows.forEach((row) => ids.add(row.id));
  }

  if (rule.rows.withOthers === 'shared') {
    const others = scopesHolding(caller, `${permission}.others`);
    if (others.teamIds.length) {
      const rows: { user_integration_id: string }[] = await manager.query(
        'SELECT user_integration_id FROM team_user_integration WHERE team_id = ANY($1)',
        [others.teamIds],
      );
      rows.forEach((row) => ids.add(row.user_integration_id));
    }
  }

  return [...ids];
}
