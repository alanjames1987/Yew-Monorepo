import { grantCovers, UserCaller } from '../../common/permission/caller';

import {
  OrganizationGrantAdminError,
  OrganizationGrantNotHeldError,
  OrganizationGrantSelfError,
} from './organization-grant.error';

// Who may change whose permissions (Trello FE0TfPQU). These are the only
// limits on someone holding organizationGrant.updateMany:
//
// 1. Nobody changes their own permissions, `*` holders included.
// 2. You can only give a permission you hold in that organization (the
//    `.others` form covers the plain one; `*` covers everything).
// 3. Only someone holding `*` there can take `*` away.
//
// Taking away anything else is open, and someone keeping a permission the
// caller doesn't hold is fine: only what changes is checked.
export function assertCanChangeGrants(
  caller: UserCaller,
  organizationId: string,
  userId: string,
  added: string[],
  removed: string[],
): void {
  if (caller.userId === userId) {
    throw new OrganizationGrantSelfError();
  }

  const held = caller.grants
    .filter((grant) => grant.organizationId === organizationId)
    .map((grant) => grant.permission);
  const holds = (permission: string) =>
    held.some((granted) => grantCovers(granted, permission));

  const notHeld = added.filter((permission) => !holds(permission)).sort();
  if (notHeld.length) {
    throw new OrganizationGrantNotHeldError(notHeld);
  }

  if (removed.includes('*') && !holds('*')) {
    throw new OrganizationGrantAdminError();
  }
}
