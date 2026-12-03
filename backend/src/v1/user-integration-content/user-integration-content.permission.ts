import { defineRecipe } from '../../common/permission/recipe';

import { UserIntegrationContentEntity } from './entities/user-integration-content.entity';
import type { UserIntegrationContentService } from './user-integration-content.service';

// Content belongs to the integration's owner. Only workers write it. (Trello
// RF4uCiqn)
export const userIntegrationContentRecipe = defineRecipe<
  UserIntegrationContentEntity,
  UserIntegrationContentService
>({
  resource: 'userIntegrationContent',
  entity: UserIntegrationContentEntity,
  methods: {
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    createOne: { system: 'workers write synced content' },
    updateOne: { system: 'workers write synced content' },
    softDeleteOne: { system: 'content reconciliation removes deleted items' },
    softDeleteByUserIntegrationId: {
      internal: 'UserIntegrationService.deleteOne, removing its content',
    },
    readLatestByExternalIds: { system: 'workers check what they already have' },
    readKnownExternalIdsByPrefix: {
      system: 'workers check what they already have',
    },
  },
});
