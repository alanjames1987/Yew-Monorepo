import { defineRecipe } from '../../common/permission/recipe';

import { TeamEntity } from './entities/team.entity';
import type { TeamService } from './team.service';

// Teams belong to their organization. (Trello RF4uCiqn)
export const teamRecipe = defineRecipe<TeamEntity, TeamService>({
  resource: 'team',
  entity: TeamEntity,
  methods: {
    createOne: { values: { organizationId: 'organizations' } },
    createDefaultOne: {
      internal:
        'OrganizationService, creating the Main team with a new organization',
    },
    readDefaultOne: {
      internal:
        'OrganizationUserService, putting a new member on the Main team',
    },
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    updateOne: { rows: { field: 'organizationId', is: 'organizations' } },
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
  },
});
