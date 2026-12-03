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
    recordSnapshot: {
      internal:
        'AgentConfigService.createOne and updateOne, after their own check',
    },
    readMany: {
      permission: 'readOne',
      rows: { field: 'organizationId', is: 'organizations' },
    },
  },
});
