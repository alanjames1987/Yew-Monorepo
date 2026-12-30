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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: { through: 'userIntegrationId', table: 'user_integration' },
  methods: {
    // Includes rows whose userId is you, if you hold
    // userIntegrationContent.read in any organization. Also rows of
    // integrations shared with a team you're on. Every other row is left out,
    // and without the grant no rows match.
    readMany: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // Includes rows whose userId is you, if you hold
    // userIntegrationContent.read in any organization. Also rows of
    // integrations shared with a team you're on. Every other row is left out,
    // and without the grant no rows match.
    readOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    createOne: { system: 'workers write synced content' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    updateOne: { system: 'workers write synced content' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    softDeleteOne: { system: 'content reconciliation removes deleted items' },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    softDeleteByUserIntegrationId: {
      internal: 'UserIntegrationService.deleteOne, removing its content',
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    readLatestByExternalIds: { system: 'workers check what they already have' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    readKnownExternalIdsByPrefix: {
      system: 'workers check what they already have',
    },
  },
});
