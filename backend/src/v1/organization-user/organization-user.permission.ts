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
    createOne: { values: { organizationId: 'organizations' } },
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
    readOrganizationIdForUser: {
      internal: "other services, for the signed-in user's own organization",
    },
    readMemberUserIdsForUser: {
      internal: 'other services; secure() replaces it once services use it',
    },
    deleteManyByUserId: {
      internal: 'UserService.deleteOne, removing a deleted account everywhere',
    },
  },
});
