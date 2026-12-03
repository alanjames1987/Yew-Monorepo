import { defineRecipe } from '../../common/permission/recipe';

import { RerankConfigEntity } from './entities/rerank-config.entity';
import type { RerankConfigService } from './rerank-config.service';

// Rerank configs belong to an organization. (Trello RF4uCiqn)
export const rerankConfigRecipe = defineRecipe<
  RerankConfigEntity,
  RerankConfigService
>({
  resource: 'rerankConfig',
  entity: RerankConfigEntity,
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
  },
});
