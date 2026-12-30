import { defineRecipe } from '../../common/permission/recipe';

import { OrganizationGrantEntity } from './entities/organization-grant.entity';
import type { OrganizationGrantService } from './organization-grant.service';

// What people can do in an organization (Trello pdbQfza6). Only admins have
// organizationGrant.* by default. Who may change whose permissions is
// checked by the service, in organization-grant.rules.ts (Trello FE0TfPQU).
export const organizationGrantRecipe = defineRecipe<
  OrganizationGrantEntity,
  OrganizationGrantService
>({
  resource: 'organizationGrant',
  entity: OrganizationGrantEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // Includes rows whose organizationId is an organization where you hold
    // organizationGrant.read. Every other row is left out, and without
    // the grant no rows match.
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // organizationGrant.update. The grants to replace are looked up
    // through this filter, so an organization outside it is "not found".
    updateMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // No restriction here: only another service calls this, and that
    // service has already restricted the request (see the reason).
    deleteManyForUserInOrganization: {
      internal:
        'OrganizationUserService, ending the grants of someone it removes from the organization',
    },
    // The list of permissions; nothing to narrow
    available: { open: "the list of permission names, not anyone's data" },
    // The baseline every member holds; nothing to narrow
    baseline: { open: "the baseline permission names, not anyone's data" },
  },
});
