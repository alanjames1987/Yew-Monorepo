import { defineRecipe } from '../../common/permission/recipe';

import { ApiKeyEntity } from './entities/api-key.entity';
import type { ApiKeyService } from './api-key.service';

// API keys belong to the user who made them. (Trello RF4uCiqn)
export const apiKeyRecipe = defineRecipe<ApiKeyEntity, ApiKeyService>({
  resource: 'apiKey',
  entity: ApiKeyEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // apiKey.create in some organization. The new row's userId must be you.
    createOne: { values: { userId: 'self' } },
    // Includes rows whose userId is you, if you hold apiKey.read in any
    // organization. With apiKey.read.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold apiKey.read in any
    // organization. With apiKey.read.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match.
    readOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold apiKey.update in any
    // organization. With apiKey.update.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match. The row to change is looked up through
    // this filter, so a row outside it is "not found".
    updateOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold apiKey.delete in any
    // organization. With apiKey.delete.others in an organization, also rows
    // whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match. The row to change is looked up through
    // this filter, so a row outside it is "not found".
    deleteOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
  },
});
