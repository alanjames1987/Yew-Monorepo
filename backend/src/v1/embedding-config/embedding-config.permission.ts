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
  methods: {
    // The service puts it in the caller's organization; the check makes sure
    // they hold the grant there
    createOne: { values: { organizationId: 'organizations' } },
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    updateOne: { rows: { field: 'organizationId', is: 'organizations' } },
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Search, RAG and agents load it with its API key to use it
    readOneWithCredentialsForUser: {
      permission: 'readOne',
      rows: { field: 'organizationId', is: 'organizations' },
    },
    readManyAlwaysApply: {
      internal:
        'UserIntegrationEmbeddingConfigService.attachAlwaysApplyConfigs, when an integration is created',
    },
  },
});
