import { defineRecipe } from '../../common/permission/recipe';

import { OrganizationEntity } from './entities/organization.entity';
import type { OrganizationService } from './organization.service';

// Organizations. The row itself is the organization, so its id is what grants
// point at. (Trello RF4uCiqn)
export const organizationRecipe = defineRecipe<
  OrganizationEntity,
  OrganizationService
>({
  resource: 'organization',
  entity: OrganizationEntity,
  methods: {
    // Question: 'open' here still means logged in (the controller requires it);
    // should the vocabulary say that?
    createOne: {
      open: 'any logged-in user can create one and becomes its owner',
    },
    createBootstrap: {
      open: 'first run only; refused once any organization exists',
    },
    readBootstrapStatus: { open: 'first run, before anyone exists' },
    addUserToDefault: {
      internal: 'UserService.createOne, adding a new account',
    },
    countOwnedBy: {
      internal: 'UserService.deleteOne, refusing to delete an owner',
    },
    // Lists the organizations you can read, which replaces today's unscoped
    // list
    readMany: {
      permission: 'readOne',
      rows: { field: 'id', is: 'organizations' },
    },
    readOne: { rows: { field: 'id', is: 'organizations' } },
    updateOne: { rows: { field: 'id', is: 'organizations' } },
    // Only the owner; no grant opens it
    transferOne: { own: 'ownerUserId' },
    setOwner: { system: 'the organization:set-owner command, for recovery' },
  },
});
