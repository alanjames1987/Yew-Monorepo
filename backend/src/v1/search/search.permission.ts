import { defineRecipe } from '../../common/permission/recipe';

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import type { SearchService } from './search.service';

// Search reads content, so its rules narrow content by its owner. It queries
// OpenSearch, so secure() would build an OpenSearch filter from these instead
// of SQL (not built in this prototype). (Trello RF4uCiqn)
export const searchRecipe = defineRecipe<
  UserIntegrationContentEntity,
  SearchService
>({
  resource: 'search',
  entity: UserIntegrationContentEntity,
  methods: {
    search: {
      permission: 'results',
      rows: { field: 'userId', is: 'self', withOthers: 'members' },
    },
    // Question: agents call this too, so it should probably take the permission
    // (rag or agent) from its caller
    searchForRag: {
      permission: 'rag',
      rows: { field: 'userId', is: 'self', withOthers: 'members' },
    },
  },
});
