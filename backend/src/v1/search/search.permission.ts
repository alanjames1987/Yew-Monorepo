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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: { through: 'userIntegrationId', table: 'user_integration' },
  methods: {
    // Includes rows whose userId is you, if you hold search.results in any
    // organization. Also rows of integrations shared with a team you're on.
    // Every other row is left out, and without the grant no rows match.
    search: {
      permission: 'results',
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // Includes rows whose userId is you, if you hold search.rag in any
    // organization. Also rows of integrations shared with a team you're on.
    // Every other row is left out, and without the grant no rows match.
    // Question: agents call this too, so it should probably take the permission
    // (rag or agent) from its caller
    searchForRag: {
      permission: 'rag',
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
  },
});
