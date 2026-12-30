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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // organizationUser.create in some organization. The new row's
    // organizationId must be an organization where you hold the grant.
    createOne: { values: { organizationId: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // organizationUser.read. Every other row is left out, and without the
    // grant no rows match.
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // organizationUser.read. Every other row is left out, and without the
    // grant no rows match.
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // organizationUser.delete. Every other row is left out, and without the
    // grant no rows match. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readOrganizationIdsForUser: {
      internal:
        'EmbeddingConfigService.readManyAlwaysApply, for a new integration of this user',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    deleteManyByUserId: {
      internal: 'UserService.deleteOne, removing a deleted account everywhere',
    },
  },
});
