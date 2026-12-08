import { defineRecipe } from '../../common/permission/recipe';

import { TeamGrantEntity } from './entities/team-grant.entity';
import type { TeamGrantService } from './team-grant.service';

// A team's permissions (Trello 8rgMr2wW). Only admins have teamGrant.* by
// default, and nothing checks that you hold what you give a team.
export const teamGrantRecipe = defineRecipe<TeamGrantEntity, TeamGrantService>({
  resource: 'teamGrant',
  entity: TeamGrantEntity,
  methods: {
    // Refused unless you hold teamGrant.readMany somewhere. The service then
    // only finds teams in organizations where you hold it.
    readMany: { all: true },
    // Refused unless you hold teamGrant.updateMany somewhere, and the
    // service only changes teams in organizations where you hold it
    updateMany: { all: true },
    // No restriction here: only another service calls this, and that
    // service has already restricted the request (see the reason).
    createMany: {
      internal:
        "TeamService, giving a new organization's Main and Admins teams their permissions",
    },
    // The list of permissions; nothing to narrow
    available: { open: "the list of permission names, not anyone's data" },
  },
});
