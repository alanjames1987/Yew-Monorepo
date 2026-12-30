import { defineRecipe } from '../../common/permission/recipe';

import { TeamEntity } from './entities/team.entity';
import type { TeamService } from './team.service';

// Teams belong to their organization. (Trello RF4uCiqn)
export const teamRecipe = defineRecipe<TeamEntity, TeamService>({
  resource: 'team',
  entity: TeamEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // team.create in some organization. The new row's organizationId must be
    // an organization where you hold the grant.
    createOne: { values: { organizationId: 'organizations' } },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    createDefaultOne: {
      internal:
        'OrganizationService, creating the Main team with a new organization',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readDefaultOne: {
      internal:
        'OrganizationUserService, putting a new member on the Main team',
    },
    // Includes rows whose organizationId is an organization where you hold
    // team.read. Every other row is left out, and without the grant no rows
    // match.
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // team.read. Every other row is left out, and without the grant no rows
    // match.
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // team.update. Every other row is left out, and without the grant no
    // rows match. The row to change is looked up through this filter, so a row
    // outside it is "not found".
    updateOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // team.delete. Every other row is left out, and without the grant no
    // rows match. The row to change is looked up through this filter, so a row
    // outside it is "not found".
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
  },
});
