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
    // No restriction: this runs without a caller (see the reason).
    // Question: 'open' here still means logged in (the controller requires it);
    // should the vocabulary say that?
    createOne: {
      open: 'any logged-in user can create one and becomes its owner',
    },
    // No restriction: this runs without a caller (see the reason).
    createBootstrap: {
      open: 'first run only; refused once any organization exists',
    },
    // No restriction: this runs without a caller (see the reason).
    readBootstrapStatus: { open: 'first run, before anyone exists' },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    addUserToDefault: {
      internal: 'UserService.createOne, adding a new account',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    countOwnedBy: {
      internal: 'UserService.deleteOne, refusing to delete an owner',
    },
    // Includes rows whose id is an organization where you hold
    // organization.readOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    // Lists the organizations you can read, which replaces today's unscoped
    // list
    readMany: {
      permission: 'readOne',
      rows: { field: 'id', is: 'organizations' },
    },
    // Includes rows whose id is an organization where you hold
    // organization.readOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    readOne: { rows: { field: 'id', is: 'organizations' } },
    // Includes rows whose id is an organization where you hold
    // organization.updateOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match. The row to change is looked up through this filter, so a row
    // outside it is "not found".
    updateOne: { rows: { field: 'id', is: 'organizations' } },
    // Only your own rows, with no grant needed: includes rows whose ownerUserId
    // is you and nothing else. The row to change is looked up through this
    // filter, so a row outside it is "not found".
    // Only the owner; no grant opens it
    transferOne: { own: 'ownerUserId' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    setOwner: { system: 'the organization:set-owner command, for recovery' },
  },
});
