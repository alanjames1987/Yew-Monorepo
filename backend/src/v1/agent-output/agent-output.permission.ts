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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // Only for yourself, with no grant needed: the new row's userId must be
    // you, or the write is refused. The search controller checks the search
    // grant before claiming.
    claim: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else. The row to change is looked up through this
    // filter, so a row outside it is "not found".
    complete: { own: 'userId' },
    // Includes rows whose userId is you, if you hold agentOutput.read in
    // any organization. Every other row is left out, and without the grant no
    // rows match. Reopening your own search shows your own saved answer
    readOneForSearch: {
      permission: 'read',
      rows: { field: 'userId', is: 'self' },
    },
    // Includes rows whose userId is you, if you hold agentOutput.read in
    // any organization. With agentOutput.read.others in an organization,
    // also rows whose userId is any member of it. Every other row is left out,
    // and without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
  },
});
