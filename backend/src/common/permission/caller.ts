import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';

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
  // The organization this request runs in (Trello ejNdM3Ei): every query is
  // narrowed to it, and grants only count there. Null only on the few routes
  // that aren't about one organization (listing your organizations, creating
  // one), where grants in every organization count.
  organizationId: string | null;
  // Every permission the user holds, each in its organization: only the
  // active organization's when organizationId is set
  grants: CallerGrant[];
  // Every organization the user is a member of
  memberships: string[];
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

// The organization asked for isn't one the user belongs to
export class NotAMemberError extends ForbiddenException {
  constructor() {
    super({
      statusCode: 403,
      error: 'organization.not_member',
      message: "You're not a member of this organization",
    });
    this.name = 'organization.not_member';
  }
}

// A request that has to run in one organization named none, and the user
// belongs to more than one, so there's no way to tell which
export class OrganizationRequiredError extends BadRequestException {
  constructor() {
    super({
      statusCode: 400,
      error: 'organization.required',
      message: 'organizationId is required',
    });
    this.name = 'organization.required';
  }
}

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
  // The organization the request runs in: the caller only holds grants
  // there. Refused when the user isn't a member of it. Null keeps every
  // organization's grants (routes not about one organization).
  organizationId: string | null = null,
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
    const inOrganization = membership.organization_id;
    if (membership.is_owner) {
      grants.push({ permission: '*', organizationId: inOrganization });
    }
    for (const permission of baseline) {
      grants.push({ permission, organizationId: inOrganization });
    }
  }
  for (const row of granted) {
    grants.push({
      permission: row.permission,
      organizationId: row.organization_id,
    });
  }

  const everywhere: UserCaller = {
    kind: 'user',
    userId,
    organizationId: null,
    grants,
    memberships: memberships.map((row) => row.organization_id),
  };
  return organizationId === null
    ? everywhere
    : inOrganization(everywhere, organizationId);
}

/**
 * The same caller, running in one organization (Trello ejNdM3Ei): only the
 * grants held there count. Refused when the user isn't a member of it.
 */
export function inOrganization(
  caller: UserCaller,
  organizationId: string,
): UserCaller {
  if (!caller.memberships.includes(organizationId)) {
    throw new NotAMemberError();
  }
  return {
    ...caller,
    organizationId,
    grants: caller.grants.filter(
      (grant) => grant.organizationId === organizationId,
    ),
  };
}

/**
 * The organization a request runs in, for services that write it onto a
 * row or filter by it themselves. A user caller on a route that isn't about
 * one organization has none, and is refused. A system caller has none
 * either: system code passes the organization it acts in explicitly.
 */
export function activeOrganizationId(caller: Caller): string {
  if (caller.kind !== 'user') {
    throw new Error(`${caller.reason} runs in no organization`);
  }
  if (!caller.organizationId) {
    throw new OrganizationRequiredError();
  }
  return caller.organizationId;
}

/**
 * The organization a write lands in: the one the request runs in, for a
 * user caller, or the one system code names (an OAuth callback, a command,
 * a worker). A user caller naming a different one is refused.
 */
export function organizationFor(caller: Caller, named?: string | null): string {
  if (caller.kind !== 'user') {
    if (!named) {
      throw new Error(
        `${caller.reason} has to name the organization it acts in`,
      );
    }
    return named;
  }
  const active = activeOrganizationId(caller);
  if (named && named !== active) {
    throw new NotAMemberError();
  }
  return active;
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
