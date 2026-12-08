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
    // Includes rows whose userId is you, if you hold search.results in any
    // organization or team. With search.results.others on a team, also rows of
    // integrations their owners shared with that team. Every other row is left
    // out, and without the grant no rows match.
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
    // organization or team. With search.rag.others on a team, also rows of
    // integrations their owners shared with that team. Every other row is left
    // out, and without the grant no rows match. Question: agents call this too,
    // so it should probably take the permission (rag or agent) from its caller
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
