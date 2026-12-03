import { defineRecipe } from '../../common/permission/recipe';

import { RagOutputEntity } from './entities/rag-output.entity';
import type { RagOutputService } from './rag-output.service';

// Saved RAG answers belong to the user who searched. (Trello RF4uCiqn)
export const ragOutputRecipe = defineRecipe<RagOutputEntity, RagOutputService>({
  resource: 'ragOutput',
  entity: RagOutputEntity,
  methods: {
    claim: {
      internal:
        'the search controller while answering, after search.rag is checked',
    },
    complete: {
      internal:
        'the search controller while answering, after search.rag is checked',
    },
    // Reopening your own search shows your own saved answer
    readOneForSearch: {
      permission: 'readMany',
      rows: { field: 'userId', is: 'self' },
    },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
