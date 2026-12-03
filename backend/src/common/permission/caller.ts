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
  // Every grant the user holds, plus `*` in each organization they own
  // (the owner always has it)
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

// A user's caller: their grant rows, plus `*` in every organization they
// own (the owner always has it, whatever their grant rows say)
export async function loadCaller(
  manager: { query: (sql: string, parameters?: unknown[]) => Promise<any[]> },
  userId: string,
): Promise<UserCaller> {
  const grants: CallerGrant[] = (
    await manager.query(
      `SELECT permission, organization_id, team_id FROM "grant" WHERE user_id = $1`,
      [userId],
    )
  ).map((row) => ({
    permission: row.permission,
    organizationId: row.organization_id,
    teamId: row.team_id,
  }));

  const owned: { id: string }[] = await manager.query(
    'SELECT id FROM organization WHERE owner_user_id = $1',
    [userId],
  );
  for (const { id } of owned) {
    grants.push({ permission: '*', organizationId: id, teamId: null });
  }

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
