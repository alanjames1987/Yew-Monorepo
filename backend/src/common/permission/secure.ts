import { ForbiddenException } from '@nestjs/common';
import { Brackets, EntityManager, SelectQueryBuilder } from 'typeorm';

import { Caller, UserCaller, grantCovers } from './caller';
import { MethodRule, Recipe, actionOfMethod } from './recipe';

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
  return `${recipe.resource}.${rule.permission ?? actionOfMethod(method)}`;
}

// The organizations where the caller holds a permission (Trello pdbQfza6)
function organizationsHolding(
  caller: UserCaller,
  permission: string,
): string[] {
  return [
    ...new Set(
      caller.grants
        .filter((grant) => grantCovers(grant.permission, permission))
        .map((grant) => grant.organizationId),
    ),
  ];
}

// Team access is read-only (Trello pdbQfza6): `shared` may only widen
// reads, and searches, which read
function assertSharedIsRead(permission: string, method: string) {
  const [resource, action] = permission.split('.');
  if (resource !== 'search' && !action.startsWith('read')) {
    throw new Error(
      `${method} uses withOthers: 'shared', but teams only give read access`,
    );
  }
}

// The integrations shared with a team the user is on
const SHARED_WITH_CALLER = `SELECT secure_shared.user_integration_id
  FROM team_user_integration secure_shared
  JOIN team_user secure_shared_member ON secure_shared_member.team_id = secure_shared.team_id
  WHERE secure_shared_member.user_id = `;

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
    return organizationsHolding(user, permission).length
      ? qb
      : qb.andWhere('1 = 0');
  }

  if (!rule.rows) {
    throw new Error(`${method} has no rows rule, so it can't narrow a query`);
  }

  const field = `${qb.alias}.${rule.rows.field}`;
  const conditions: [string, Record<string, unknown>][] = [];
  const held = organizationsHolding(user, permission);

  if (rule.rows.is === 'self' && held.length) {
    const self = parameterName('self');
    conditions.push([`${field} = :${self}`, { [self]: user.userId }]);
  }

  if (rule.rows.is === 'organizations' && held.length) {
    const organizations = parameterName('organizations');
    conditions.push([
      `${field} IN (:...${organizations})`,
      { [organizations]: held },
    ]);
  }

  if (rule.rows.withOthers === 'organization') {
    const others = organizationsHolding(user, `${permission}.others`);
    if (others.length) {
      const organizations = parameterName('member_organizations');
      conditions.push([
        `${field} IN (SELECT secure_member.user_id FROM organization_user secure_member WHERE secure_member.organization_id IN (:...${organizations}))`,
        { [organizations]: others },
      ]);
    }
  }

  if (rule.rows.withOthers === 'shared' && held.length) {
    assertSharedIsRead(permission, method);
    if (!rule.rows.integration) {
      throw new Error(`${method} shares by integration but names no field`);
    }
    const self = parameterName('shared_user');
    conditions.push([
      `${qb.alias}.${rule.rows.integration} IN (${SHARED_WITH_CALLER}:${self})`,
      { [self]: user.userId },
    ]);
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
  const held = organizationsHolding(user, permission);
  if (!held.length) {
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
        : reachableOrganizationIds(user, permission);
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
      if (!held.includes(value as string)) {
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

// The organizations where the caller holds a permission
export function reachableOrganizationIds(
  caller: UserCaller,
  permission: string,
): string[] {
  return organizationsHolding(caller, permission);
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

  if (organizationsHolding(caller, permission).length) {
    ids.add(caller.userId);
  }

  if (rule.rows.withOthers === 'organization') {
    const others = organizationsHolding(caller, `${permission}.others`);
    if (others.length) {
      const rows: { user_id: string }[] = await manager.query(
        'SELECT user_id FROM organization_user WHERE organization_id = ANY($1)',
        [others],
      );
      rows.forEach((row) => ids.add(row.user_id));
    }
  }

  return [...ids];
}

/**
 * The integration ids a caller reaches with a method whose rule is
 * `rows: { is: 'self', withOthers: 'shared' }` (Trello pdbQfza6): their own
 * integrations, plus every integration shared with a team they're on, as
 * long as they hold the grant. The one lookup search filters OpenSearch on.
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
  if (!organizationsHolding(caller, permission).length) {
    return [];
  }

  const ids = new Set<string>();
  const own: { id: string }[] = await manager.query(
    'SELECT id FROM user_integration WHERE user_id = $1 AND deleted_at IS NULL',
    [caller.userId],
  );
  own.forEach((row) => ids.add(row.id));

  if (rule.rows.withOthers === 'shared') {
    assertSharedIsRead(permission, method);
    const shared: { user_integration_id: string }[] = await manager.query(
      `${SHARED_WITH_CALLER}$1`,
      [caller.userId],
    );
    shared.forEach((row) => ids.add(row.user_integration_id));
  }

  return [...ids];
}
