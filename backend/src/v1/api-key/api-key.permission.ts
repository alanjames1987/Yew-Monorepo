import { defineRecipe } from '../../common/permission/recipe';

import { ApiKeyEntity } from './entities/api-key.entity';
import type { ApiKeyService } from './api-key.service';

// API keys belong to the user who made them. (Trello RF4uCiqn)
export const apiKeyRecipe = defineRecipe<ApiKeyEntity, ApiKeyService>({
  resource: 'apiKey',
  entity: ApiKeyEntity,
  methods: {
    createOne: { values: { userId: 'self' } },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    updateOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
