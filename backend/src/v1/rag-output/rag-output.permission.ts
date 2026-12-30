import { defineRecipe } from '../../common/permission/recipe';

import { RagOutputEntity } from './entities/rag-output.entity';
import type { RagOutputService } from './rag-output.service';

// Saved RAG answers belong to the user who searched. (Trello RF4uCiqn)
export const ragOutputRecipe = defineRecipe<RagOutputEntity, RagOutputService>({
  resource: 'ragOutput',
  entity: RagOutputEntity,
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
    // Includes rows whose userId is you, if you hold ragOutput.read in any
    // organization. Every other row is left out, and without the grant no rows
    // match. Reopening your own search shows your own saved answer
    readOneForSearch: {
      permission: 'read',
      rows: { field: 'userId', is: 'self' },
    },
    // Includes rows whose userId is you, if you hold ragOutput.read in any
    // organization. With ragOutput.read.others in an organization, also
    // rows whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
  },
});
