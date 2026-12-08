import { defineRecipe } from '../../common/permission/recipe';

import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';
import { embeddingConfigRecipe } from '../embedding-config/embedding-config.permission';
import { userIntegrationRecipe } from '../user-integration/user-integration.permission';
import type { UserIntegrationEmbeddingConfigService } from './user-integration-embedding-config.service';

// Attachments of an embedding config to an integration belong to the
// integration's owner. (Trello RF4uCiqn)
export const userIntegrationEmbeddingConfigRecipe = defineRecipe<
  UserIntegrationEmbeddingConfigEntity,
  UserIntegrationEmbeddingConfigService
>({
  resource: 'userIntegrationEmbeddingConfig',
  entity: UserIntegrationEmbeddingConfigEntity,
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // userIntegrationEmbeddingConfig.createOne in some organization or team.
    // userIntegrationId must point at a userIntegration you could updateOne
    // (checked with that recipe), or it is "not found". embeddingConfigId must
    // point at a embeddingConfig you could readOne (checked with that recipe),
    // or it is "not found".
    // The owner is copied from the integration, so there's no owner value to
    // check: you attach to an integration you could update, with a config you
    // could read
    createOne: {
      values: {},
      references: {
        userIntegrationId: {
          recipe: () => userIntegrationRecipe,
          method: 'updateOne',
        },
        embeddingConfigId: {
          recipe: () => embeddingConfigRecipe,
          method: 'readOne',
        },
      },
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    attachAlwaysApplyConfigs: {
      internal:
        'UserIntegrationService.createOne, attaching the always-apply configs',
    },
    // Includes rows whose userId is you, if you hold
    // userIntegrationEmbeddingConfig.readMany in any organization or team. With
    // userIntegrationEmbeddingConfig.readMany.others on a team, also rows of
    // integrations their owners shared with that team. Every other row is left
    // out, and without the grant no rows match.
    readMany: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // Includes rows whose userId is you, if you hold
    // userIntegrationEmbeddingConfig.readOne in any organization or team. With
    // userIntegrationEmbeddingConfig.readOne.others on a team, also rows of
    // integrations their owners shared with that team. Every other row is left
    // out, and without the grant no rows match.
    readOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // Includes rows whose userId is you, if you hold
    // userIntegrationEmbeddingConfig.deleteOne in any organization or team.
    // With userIntegrationEmbeddingConfig.deleteOne.others on a team, also rows
    // of integrations their owners shared with that team. Every other row is
    // left out, and without the grant no rows match. The row to change is
    // looked up through this filter, so a row outside it is "not found".
    deleteOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    readManyAttached: { system: 'the embedding indexer' },
  },
});
