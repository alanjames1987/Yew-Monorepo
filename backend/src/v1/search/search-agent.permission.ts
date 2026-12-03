import { defineRecipe } from '../../common/permission/recipe';
import type { SearchAgentService } from './search-agent.service';

// Agent answers. It searches through SearchService, which narrows the results.
// (Trello RF4uCiqn)
export const searchAgentRecipe = defineRecipe<unknown, SearchAgentService>({
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    run: {
      internal:
        'the search controller, after search.agent is checked; its searches go through SearchService',
    },
  },
});
