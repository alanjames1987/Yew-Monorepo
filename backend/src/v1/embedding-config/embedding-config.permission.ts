import { defineRecipe } from '../../common/permission/recipe';

import { EmbeddingConfigEntity } from './entities/embedding-config.entity';
import type { EmbeddingConfigService } from './embedding-config.service';

// Embedding configs belong to an organization. (Trello RF4uCiqn)
export const embeddingConfigRecipe = defineRecipe<
  EmbeddingConfigEntity,
  EmbeddingConfigService
>({
  resource: 'embeddingConfig',
  entity: EmbeddingConfigEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // embeddingConfig.create in some organization. The new row's
    // organizationId must be an organization where you hold the grant. The
    // request names it.
    createOne: { values: { organizationId: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // embeddingConfig.read. Every other row is left out, and without the
    // grant no rows match.
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // embeddingConfig.read. Every other row is left out, and without the
    // grant no rows match.
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // embeddingConfig.update. Every other row is left out, and without the
    // grant no rows match. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    updateOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // embeddingConfig.delete. Every other row is left out, and without the
    // grant no rows match. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // embeddingConfig.read. Every other row is left out, and without the
    // grant no rows match. Search, RAG and agents load it with its API key to
    // use it
    readOneWithCredentialsForUser: {
      permission: 'read',
      rows: { field: 'organizationId', is: 'organizations' },
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readManyAlwaysApply: {
      internal:
        'UserIntegrationEmbeddingConfigService.attachAlwaysApplyConfigs, when an integration is created',
    },
  },
});
