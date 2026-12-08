import { defineRecipe } from '../../common/permission/recipe';

import { TeamConfigEntity } from './entities/team-config.entity';
import type { TeamConfigService } from './team-config.service';

// The configs a team searches with (Trello 8rgMr2wW). Only admins have
// teamConfig.* by default.
export const teamConfigRecipe = defineRecipe<
  TeamConfigEntity,
  TeamConfigService
>({
  resource: 'teamConfig',
  entity: TeamConfigEntity,
  methods: {
    // Includes rows in organizations where you hold teamConfig.readOne. A
    // grant on a team counts for that team's organization. Every other row
    // is left out, and without the grant no rows match.
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows in organizations where you hold teamConfig.updateOne,
    // and only sets configs from the team's own organization
    updateOne: { rows: { field: 'organizationId', is: 'organizations' } },
  },
});
