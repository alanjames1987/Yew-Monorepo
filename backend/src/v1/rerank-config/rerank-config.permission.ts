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
    // A write, so nothing is filtered: it is refused unless you hold
    // rerankConfig.createOne in some organization or team. The new row's
    // organizationId must be an organization where you hold the grant (directly
    // or through a team).
    // The service puts it in the caller's organization; the check makes sure
    // they hold the grant there
    createOne: { values: { organizationId: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // rerankConfig.readMany. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    readMany: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // rerankConfig.readOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    readOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // rerankConfig.updateOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match. The row to change is looked up through this filter, so a row
    // outside it is "not found".
    updateOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // rerankConfig.deleteOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match. The row to change is looked up through this filter, so a row
    // outside it is "not found".
    deleteOne: { rows: { field: 'organizationId', is: 'organizations' } },
    // Includes rows whose organizationId is an organization where you hold
    // rerankConfig.readOne. A grant on a team counts for that team's
    // organization. Every other row is left out, and without the grant no rows
    // match.
    // Search, RAG and agents load it with its API key to use it
    readOneWithCredentialsForUser: {
      permission: 'readOne',
      rows: { field: 'organizationId', is: 'organizations' },
    },
    // Like readOneWithCredentialsForUser, without the credentials: which
    // config a search used. Configs in their own settings are usable too
    // (see the service).
    readOneUsable: {
      permission: 'readOne',
      rows: { field: 'organizationId', is: 'organizations' },
    },
  },
});
