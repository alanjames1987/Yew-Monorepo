import { defineRecipe } from '../../common/permission/recipe';
import type { SearchAgentService } from './search-agent.service';

// Agent answers. It searches through SearchService, which narrows the results.
// (Trello RF4uCiqn)
export const searchAgentRecipe = defineRecipe<unknown, SearchAgentService>({
  methods: {
    run: {
      internal:
        'the search controller, after search.agent is checked; its searches go through SearchService',
    },
  },
});
