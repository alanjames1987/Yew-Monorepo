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
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    // Question: should saving an answer need its own grant, or is search.agent
    // enough?
    claim: {
      internal:
        'the search controller while answering, after search.agent is checked',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    complete: {
      internal:
        'the search controller while answering, after search.agent is checked',
    },
    // Includes rows whose userId is you, if you hold agentOutput.readMany in
    // any organization or team. Every other row is left out, and without the
    // grant no rows match.
    // Reopening your own search shows your own saved answer
    readOneForSearch: {
      permission: 'readMany',
      rows: { field: 'userId', is: 'self' },
    },
    // Includes rows whose userId is you, if you hold agentOutput.readMany in
    // any organization or team. With agentOutput.readMany.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
