import { defineRecipe } from '../../common/permission/recipe';

import { TeamUserEntity } from './entities/team-user.entity';
import type { TeamUserService } from './team-user.service';

// Team memberships belong to their organization: adding someone to a team is an
// organization action. (Trello RF4uCiqn)
export const teamUserRecipe = defineRecipe<TeamUserEntity, TeamUserService>({
  resource: 'teamUser',
  entity: TeamUserEntity,
  methods: {
    // Question: should a grant on the team itself be enough to add people to
    // it?
    createOne: { values: { organizationId: 'organizations' } },
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
  },
});
