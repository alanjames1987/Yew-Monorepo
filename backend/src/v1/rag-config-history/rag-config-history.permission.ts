import { defineRecipe } from '../../common/permission/recipe';

import { RagConfigHistoryEntity } from './entities/rag-config-history.entity';
import type { RagConfigHistoryService } from './rag-config-history.service';

// A RAG config's history belongs to the config's organization. Reading it needs
// ragConfig.read. (Trello RF4uCiqn)
export const ragConfigHistoryRecipe = defineRecipe<
  RagConfigHistoryEntity,
  RagConfigHistoryService
>({
  resource: 'ragConfig',
  entity: RagConfigHistoryEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    recordSnapshot: {
      internal:
        'RagConfigService.createOne and updateOne, after their own check',
    },
    // Includes rows whose organizationId is an organization where you hold
    // ragConfig.read. Every other row is left out, and without the grant no
    // rows match.
    readMany: {
      permission: 'read',
      rows: { field: 'organizationId', is: 'organizations' },
    },
  },
});
