import { defineRecipe } from '../../common/permission/recipe';

import { AgentOutputEntity } from './entities/agent-output.entity';
import type { AgentOutputService } from './agent-output.service';

// Saved agent answers belong to the user who searched. (Trello RF4uCiqn)
export const agentOutputRecipe = defineRecipe<
  AgentOutputEntity,
  AgentOutputService
>({
  resource: 'agentOutput',
  entity: AgentOutputEntity,
  methods: {
    // Question: should saving an answer need its own grant, or is search.agent
    // enough?
    claim: {
      internal:
        'the search controller while answering, after search.agent is checked',
    },
    complete: {
      internal:
        'the search controller while answering, after search.agent is checked',
    },
    // Reopening your own search shows your own saved answer
    readOneForSearch: {
      permission: 'readMany',
      rows: { field: 'userId', is: 'self' },
    },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
