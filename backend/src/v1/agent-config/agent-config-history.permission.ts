import { defineRecipe } from '../../common/permission/recipe';

import { AgentConfigHistoryEntity } from './entities/agent-config-history.entity';
import type { AgentConfigHistoryService } from './agent-config-history.service';

// An agent config's history belongs to the config's organization. Reading it
// needs agentConfig.read. (Trello RF4uCiqn)
export const agentConfigHistoryRecipe = defineRecipe<
  AgentConfigHistoryEntity,
  AgentConfigHistoryService
>({
  resource: 'agentConfig',
  entity: AgentConfigHistoryEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    recordSnapshot: {
      internal:
        'AgentConfigService.createOne and updateOne, after their own check',
    },
    // Includes rows whose organizationId is an organization where you hold
    // agentConfig.read. Every other row is left out, and without the grant
    // no rows match.
    readMany: {
      permission: 'read',
      rows: { field: 'organizationId', is: 'organizations' },
    },
  },
});
