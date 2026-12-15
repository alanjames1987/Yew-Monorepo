import { defineRecipe } from '../../common/permission/recipe';

import { ApiKeyEntity } from './entities/api-key.entity';
import type { ApiKeyService } from './api-key.service';

// API keys belong to the user who made them. (Trello RF4uCiqn)
export const apiKeyRecipe = defineRecipe<ApiKeyEntity, ApiKeyService>({
  resource: 'apiKey',
  entity: ApiKeyEntity,
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // apiKey.createOne in some organization. The new row's userId must be you.
    createOne: { values: { userId: 'self' } },
    // Includes rows whose userId is you, if you hold apiKey.readMany in any
    // organization. With apiKey.readMany.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold apiKey.readOne in any
    // organization. With apiKey.readOne.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match.
    readOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold apiKey.updateOne in any
    // organization. With apiKey.updateOne.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match. The row to change is looked up through
    // this filter, so a row outside it is "not found".
    updateOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold apiKey.deleteOne in any
    // organization. With apiKey.deleteOne.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match. The row to change is looked up through
    // this filter, so a row outside it is "not found".
    deleteOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
  },
});
