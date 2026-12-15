import { UnauthorizedException } from '@nestjs/common';

import { MEMBER_PERMISSIONS } from '../../v1/permission/permission.list';

// Who a service method is acting for (Trello RF4uCiqn). Services would take
// this instead of a bare userId, so a recipe can see what the caller holds.

export interface CallerGrant {
  permission: string;
  // The organization the permission is held in
  organizationId: string;
}

export interface UserCaller {
  kind: 'user';
  userId: string;
  // Every permission the user holds, each in its organization
  grants: CallerGrant[];
}

// Workers, migrations and other code acting for no particular user
export interface SystemCaller {
  kind: 'system';
  reason: string;
}

export type Caller = UserCaller | SystemCaller;

export function systemCaller(reason: string): SystemCaller {
  return { kind: 'system', reason };
}

// Whether a grant covers a required permission: `*`, the same
// permission, or its `.others` form (which is wider)
export function grantCovers(granted: string, required: string): boolean {
  return (
    granted === '*' ||
    granted === required ||
    (!required.endsWith('.others') && granted === `${required}.others`)
  );
}

type Queryable = {
  query: (sql: string, parameters?: unknown[]) => Promise<any[]>;
};

/**
 * Every permission a user holds, in each organization they belong to
 * (Trello pdbQfza6). The only reader of grants: nothing else reads
 * organization_grant, so this is the one place to change when grants move
 * somewhere else (SpiceDB, say). In each organization the user is a member
 * of, they hold:
 *
 * - their active grants (soft-deleted ones are history, never permissions)
 * - the baseline every member holds (MEMBER_PERMISSIONS, unless a test
 *   passes its own)
 * - `*`, if they own the organization; it can't be taken away
 *
 * Teams hold no permissions: they only decide which shared integrations
 * someone sees, and secure() reads team_user for that itself.
 */
export async function loadCaller(
  manager: Queryable,
  userId: string,
  baseline: readonly string[] = MEMBER_PERMISSIONS,
): Promise<UserCaller> {
  const memberships: { organization_id: string; is_owner: boolean }[] =
    await manager.query(
      `SELECT organization_user.organization_id,
              organization.owner_user_id = organization_user.user_id AS is_owner
       FROM organization_user
       JOIN organization ON organization.id = organization_user.organization_id
       WHERE organization_user.user_id = $1`,
      [userId],
    );
  const granted: { organization_id: string; permission: string }[] =
    await manager.query(
      `SELECT organization_grant.organization_id, organization_grant.permission
       FROM organization_grant
       JOIN organization_user
         ON organization_user.organization_id = organization_grant.organization_id
        AND organization_user.user_id = organization_grant.user_id
       WHERE organization_grant.user_id = $1
         AND organization_grant.deleted_at IS NULL`,
      [userId],
    );

  const grants: CallerGrant[] = [];
  for (const membership of memberships) {
    const organizationId = membership.organization_id;
    if (membership.is_owner) {
      grants.push({ permission: '*', organizationId });
    }
    for (const permission of baseline) {
      grants.push({ permission, organizationId });
    }
  }
  for (const row of granted) {
    grants.push({
      permission: row.permission,
      organizationId: row.organization_id,
    });
  }

  return { kind: 'user', userId, grants };
}

// Every permission a caller holds, in any organization, without repeats
export function permissionsOf(caller: UserCaller): string[] {
  return [...new Set(caller.grants.map((grant) => grant.permission))].sort();
}

// The caller a guard attached to a signed-in request. Refuses rather than
// falling back to anything wider, so a route that forgot its guard can't
// act for nobody.
export function callerOf(request: { caller?: UserCaller }): UserCaller {
  if (!request.caller) {
    throw new UnauthorizedException();
  }
  return request.caller;
}

// Who a caller is, for log lines: the user's id, or "system (reason)"
export function callerLabel(caller: Caller): string {
  return caller.kind === 'user' ? caller.userId : `system (${caller.reason})`;
}

// The user a caller acts as, for fields like createdByUserId. Only a user
// caller has one; the system is refused rather than guessed at.
export function actingUserId(caller: Caller): string {
  if (caller.kind !== 'user') {
    throw new Error(`${caller.reason} has no user to act as`);
  }
  return caller.userId;
}
