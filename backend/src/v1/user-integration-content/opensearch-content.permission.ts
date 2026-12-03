import { defineRecipe } from '../../common/permission/recipe';
import type { OpenSearchContentService } from './opensearch-content.service';

// Writes content to OpenSearch. Workers only. (Trello RF4uCiqn)
export const openSearchContentRecipe = defineRecipe<
  unknown,
  OpenSearchContentService
>({
  methods: {
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    indexOne: { system: 'content indexing' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    deleteOne: { system: 'content deletion' },
  },
});
