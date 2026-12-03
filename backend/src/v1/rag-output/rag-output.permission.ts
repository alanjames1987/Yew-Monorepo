import { defineRecipe } from '../../common/permission/recipe';

import { RagOutputEntity } from './entities/rag-output.entity';
import type { RagOutputService } from './rag-output.service';

// Saved RAG answers belong to the user who searched. (Trello RF4uCiqn)
export const ragOutputRecipe = defineRecipe<RagOutputEntity, RagOutputService>({
  resource: 'ragOutput',
  entity: RagOutputEntity,
  methods: {
    // Only for yourself, with no grant needed: the new row's userId must be
    // you, or the write is refused. The search controller checks the search
    // grant before claiming.
    claim: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else. The row to change is looked up through this
    // filter, so a row outside it is "not found".
    complete: { own: 'userId' },
    // Includes rows whose userId is you, if you hold ragOutput.readMany in any
    // organization or team. Every other row is left out, and without the grant
    // no rows match.
    // Reopening your own search shows your own saved answer
    readOneForSearch: {
      permission: 'readMany',
      rows: { field: 'userId', is: 'self' },
    },
    // Includes rows whose userId is you, if you hold ragOutput.readMany in any
    // organization or team. With ragOutput.readMany.others on an organization,
    // also rows whose userId is any member of it; on a team, only that team's
    // members. Every other row is left out, and without the grant no rows
    // match.
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
