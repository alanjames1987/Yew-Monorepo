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
    attachAlwaysApplyConfigs: {
      internal:
        'UserIntegrationService.createOne, attaching the always-apply configs',
    },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readManyAttached: { system: 'the embedding indexer' },
  },
});
