import { defineRecipe } from '../../common/permission/recipe';

import { TeamUserIntegrationEntity } from './entities/team-user-integration.entity';
import type { TeamUserIntegrationService } from './team-user-integration.service';

// Integrations shared with teams (Trello 8rgMr2wW)
export const teamUserIntegrationRecipe = defineRecipe<
  TeamUserIntegrationEntity,
  TeamUserIntegrationService
>({
  resource: 'teamUserIntegration',
  entity: TeamUserIntegrationEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: { through: 'userIntegrationId', table: 'user_integration' },
  methods: {
    // Refused unless you hold teamUserIntegration.create somewhere. The
    // service then only lets you share your own integration, with a team in
    // an organization you're in.
    createOne: { all: true },
    // Refused unless you hold teamUserIntegration.read somewhere. The
    // service then only finds shares of your own integrations, and shares
    // with teams you're on.
    readMany: { all: true },
    // Refused unless you hold teamUserIntegration.delete somewhere. The
    // service then only finds shares of your own integrations.
    deleteOne: { all: true },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    deleteManyForUserInOrganization: {
      internal:
        'OrganizationUserService, unsharing the integrations of someone who leaves',
    },
  },
});
