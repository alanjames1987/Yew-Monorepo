import { defineRecipe } from '../../common/permission/recipe';

import { AgentConfigHistoryEntity } from './entities/agent-config-history.entity';
import type { AgentConfigHistoryService } from './agent-config-history.service';

// An agent config's history belongs to the config's organization. Reading it
// needs agentConfig.readOne. (Trello RF4uCiqn)
export const agentConfigHistoryRecipe = defineRecipe<
  AgentConfigHistoryEntity,
  AgentConfigHistoryService
>({
  resource: 'agentConfig',
  entity: AgentConfigHistoryEntity,
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    recordSnapshot: {
      internal:
        'AgentConfigService.createOne and updateOne, after their own check',
    },
    // Includes rows whose organizationId is an organization where you hold
    // agentConfig.readOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    readMany: {
      permission: 'readOne',
      rows: { field: 'organizationId', is: 'organizations' },
    },
  },
});
