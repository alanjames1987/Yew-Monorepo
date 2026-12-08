import { UnauthorizedException } from '@nestjs/common';

// Who a service method is acting for (Trello RF4uCiqn). Services would take
// this instead of a bare userId, so a recipe can see what the caller holds.

export interface CallerGrant {
  permission: string;
  // exactly one of these two, like a grant row
  organizationId: string | null;
  teamId: string | null;
}

export interface UserCaller {
  kind: 'user';
  userId: string;
  // Every permission the user's teams hold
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

// A user's caller: every permission their teams hold, each tied to its team.
// People hold no permissions of their own (Trello 8rgMr2wW).
export async function loadCaller(
  manager: { query: (sql: string, parameters?: unknown[]) => Promise<any[]> },
  userId: string,
): Promise<UserCaller> {
  const grants: CallerGrant[] = (
    await manager.query(
      `SELECT team_grant.permission, team_grant.team_id
       FROM team_grant
       JOIN team_user ON team_user.team_id = team_grant.team_id
       WHERE team_user.user_id = $1`,
      [userId],
    )
  ).map((row) => ({
    permission: row.permission,
    organizationId: null,
    teamId: row.team_id,
  }));

  return { kind: 'user', userId, grants };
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
