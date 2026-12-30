import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  inOrganization,
  loadCaller,
  NotAMemberError,
  OrganizationRequiredError,
  permissionsOf,
  UserCaller,
} from '../../common/permission/caller';
import type { OrganizationScope } from '../../common/organization/organization-scope';

// Which organization a signed-in request runs in (Trello ejNdM3Ei)
export interface CallerOrganization {
  // What the route allows
  scope: OrganizationScope;
  // The organizationId query parameter, if sent
  requested?: string;
  // The organization the credential itself is tied to: an API key or an
  // MCP connection only ever works in the organization it was made for
  bound?: string | null;
}

import { OrganizationGrantEntity } from '../organization-grant/entities/organization-grant.entity';

// Reads a user's permissions for GrantGuard. Kept apart from any grant API so
// the @Global GrantAuthModule stays small and free of module cycles.
@Injectable()
export class GrantAuthService {
  constructor(
    @InjectRepository(OrganizationGrantEntity)
    private readonly organizationGrantRepository: Repository<OrganizationGrantEntity>,
  ) {}

  // Who a signed-in request acts for: the user and every permission they
  // hold, with the organization each one is in. Services narrow their
  // queries with it (Trello RF4uCiqn).
  async readCaller(
    userId: string,
    organization: CallerOrganization = { scope: 'any' },
  ): Promise<UserCaller> {
    const caller = await loadCaller(
      this.organizationGrantRepository.manager,
      userId,
    );
    return narrowCaller(caller, organization);
  }

  // Every permission the user holds, in any organization
  async readPermissionsForUser(userId: string): Promise<string[]> {
    return permissionsOf(await this.readCaller(userId));
  }
}

/**
 * The caller running in the organization a request asked for (Trello
 * ejNdM3Ei). A credential tied to an organization always runs there, and a
 * request naming another one is refused. Otherwise the route's scope
 * decides: see OrganizationScope.
 */
export function narrowCaller(
  caller: UserCaller,
  organization: CallerOrganization,
): UserCaller {
  if (organization.bound) {
    if (
      organization.requested &&
      organization.requested !== organization.bound
    ) {
      throw new NotAMemberError();
    }
    return inOrganization(caller, organization.bound);
  }
  if (organization.scope === 'any') {
    return caller;
  }
  if (organization.requested) {
    return inOrganization(caller, organization.requested);
  }
  if (caller.memberships.length === 1) {
    return inOrganization(caller, caller.memberships[0]);
  }
  if (organization.scope === 'optional') {
    return caller;
  }
  // Someone in no organization has nowhere to work, which is a 403 like any
  // other organization they aren't in, not a missing parameter
  if (caller.memberships.length === 0) {
    throw new NotAMemberError();
  }
  throw new OrganizationRequiredError();
}
