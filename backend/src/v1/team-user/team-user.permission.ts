import { defineRecipe } from '../../common/permission/recipe';

import { TeamUserEntity } from './entities/team-user.entity';
import type { TeamUserService } from './team-user.service';

// Team memberships belong to their organization: adding someone to a team is an
// organization action. (Trello RF4uCiqn)
export const teamUserRecipe = defineRecipe<TeamUserEntity, TeamUserService>({
  resource: 'teamUser',
  entity: TeamUserEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // teamUser.create in some organization. The new row's organizationId
    // must be an organization where you hold the grant. Question: should a
    // grant on the team itself be enough to add people to it?
    createOne: { values: { organizationId: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // teamUser.read. Every other row is left out, and without the grant no
    // rows match.
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // teamUser.read. Every other row is left out, and without the grant no
    // rows match.
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // teamUser.delete. Every other row is left out, and without the grant no
    // rows match. The row to change is looked up through this filter, so a row
    // outside it is "not found".
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
  },
});
