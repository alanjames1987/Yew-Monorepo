import { defineRecipe } from '../../common/permission/recipe';

import { UserIntegrationEntity } from './entities/user-integration.entity';
import type { UserIntegrationService } from './user-integration.service';

// Integrations belong to the user who connected them. With .others grants,
// people see each other's. (Trello RF4uCiqn)
export const userIntegrationRecipe = defineRecipe<
  UserIntegrationEntity,
  UserIntegrationService
>({
  resource: 'userIntegration',
  entity: UserIntegrationEntity,
  methods: {
    createOne: { values: { userId: 'self' } },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    updateOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOnePolling: { system: 'the poller and credential refresh' },
    readManyPolling: { system: 'the polling scheduler' },
    readIdsByUserIds: {
      internal:
        'SearchService, after narrowing to the people the caller can search',
    },
    // Starting OAuth connects your own account
    authorize: { permission: 'createOne', values: { userId: 'self' } },
    callback: {
      open: "the provider's redirect; the state token ties it to authorize",
    },
  },
});
