import { defineRecipe } from '../../common/permission/recipe';

import { RagConfigHistoryEntity } from './entities/rag-config-history.entity';
import type { RagConfigHistoryService } from './rag-config-history.service';

// A RAG config's history belongs to the config's organization. Reading it needs
// ragConfig.readOne. (Trello RF4uCiqn)
export const ragConfigHistoryRecipe = defineRecipe<
  RagConfigHistoryEntity,
  RagConfigHistoryService
>({
  resource: 'ragConfig',
  entity: RagConfigHistoryEntity,
  methods: {
    recordSnapshot: {
      internal:
        'RagConfigService.createOne and updateOne, after their own check',
    },
    readMany: {
      permission: 'readOne',
      rows: { field: 'organizationId', is: 'organizations' },
    },
  },
});
