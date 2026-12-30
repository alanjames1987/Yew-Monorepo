import { defineRecipe } from '../../common/permission/recipe';

import { IntegrationConfigEntity } from './entities/integration-config.entity';
import type { IntegrationConfigService } from './integration-config.service';

// Integration configs belong to a user today (user_id), unlike the other
// configs. (Trello RF4uCiqn)
export const integrationConfigRecipe = defineRecipe<
  IntegrationConfigEntity,
  IntegrationConfigService
>({
  resource: 'integrationConfig',
  entity: IntegrationConfigEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // integrationConfig.create in some organization. The new row's userId
    // must be you. Question: integration configs are still per user; should
    // they move to the organization like the other configs?
    createOne: { values: { userId: 'self' } },
    // Includes rows whose userId is you, if you hold integrationConfig.read
    // in any organization. Nobody else's are included: these hold credentials,
    // so there is no .others.
    readMany: { rows: { field: 'userId', is: 'self' } },
    // Includes rows whose userId is you, if you hold integrationConfig.read
    // in any organization. Nobody else's are included: these hold credentials,
    // so there is no .others.
    readOne: { rows: { field: 'userId', is: 'self' } },
    // Includes rows whose userId is you, if you hold
    // integrationConfig.update in any organization. Nobody else's are
    // included: these hold credentials, so there is no .others. The row to
    // change is looked up through this filter, so a row outside it is "not
    // found".
    updateOne: { rows: { field: 'userId', is: 'self' } },
    // Includes rows whose userId is you, if you hold
    // integrationConfig.delete in any organization. Nobody else's are
    // included: these hold credentials, so there is no .others. The row to
    // change is looked up through this filter, so a row outside it is "not
    // found".
    deleteOne: { rows: { field: 'userId', is: 'self' } },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    getCredentialsForInjection: {
      system: 'workers inject the config into a task they run',
    },
  },
});
