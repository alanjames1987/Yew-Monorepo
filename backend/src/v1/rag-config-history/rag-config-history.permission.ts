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
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    recordSnapshot: {
      internal:
        'RagConfigService.createOne and updateOne, after their own check',
    },
    // Includes rows whose organizationId is an organization where you hold
    // ragConfig.readOne. A grant on a team counts for that team's organization.
    // Every other row is left out, and without the grant no rows match.
    readMany: {
      permission: 'readOne',
      rows: { field: 'organizationId', is: 'organizations' },
    },
  },
});
