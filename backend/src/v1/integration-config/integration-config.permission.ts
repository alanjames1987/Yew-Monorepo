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
  methods: {
    // Question: integration configs are still per user; should they move to the
    // organization like the other configs?
    createOne: { values: { userId: 'self' } },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    updateOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    getCredentialsForInjection: {
      system: 'workers inject the config into a task they run',
    },
  },
});
