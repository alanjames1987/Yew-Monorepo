import { defineRecipe } from '../../common/permission/recipe';
import type { SearchRagService } from './search-rag.service';

// RAG answers. It searches through SearchService, which narrows the results.
// (Trello RF4uCiqn)
export const searchRagRecipe = defineRecipe<unknown, SearchRagService>({
  methods: {
    summarize: {
      internal:
        'the search controller, after search.rag is checked; its searches go through SearchService',
    },
  },
});
