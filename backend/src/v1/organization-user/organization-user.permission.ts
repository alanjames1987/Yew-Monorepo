import { defineRecipe } from '../../common/permission/recipe';

import { OrganizationUserEntity } from './entities/organization-user.entity';
import type { OrganizationUserService } from './organization-user.service';

// Memberships belong to their organization: adding or removing someone is an
// organization action. (Trello RF4uCiqn)
export const organizationUserRecipe = defineRecipe<
  OrganizationUserEntity,
  OrganizationUserService
>({
  resource: 'organizationUser',
  entity: OrganizationUserEntity,
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // organizationUser.createOne in some organization or team. The new row's
    // organizationId must be an organization where you hold the grant (directly
    // or through a team).
    createOne: { values: { organizationId: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // organizationUser.readMany. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // organizationUser.readOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // organizationUser.deleteOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match. The row to change is looked up through this filter, so a row
    // outside it is "not found".
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readOrganizationIdForUser: {
      internal: "other services, for the signed-in user's own organization",
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readMemberUserIdsForUser: {
      internal: 'other services; secure() replaces it once services use it',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    deleteManyByUserId: {
      internal: 'UserService.deleteOne, removing a deleted account everywhere',
    },
  },
});
