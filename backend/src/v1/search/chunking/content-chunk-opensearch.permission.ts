import { defineRecipe } from '../../../common/permission/recipe';
import type { ContentChunkOpenSearchService } from './content-chunk-opensearch.service';

// Writes content chunks to OpenSearch. Workers only. (Trello RF4uCiqn)
export const contentChunkOpenSearchRecipe = defineRecipe<
  unknown,
  ContentChunkOpenSearchService
>({
  methods: {
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    indexChunks: { system: 'content indexing' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    deleteChunksByContentId: { system: 'content deletion' },
  },
});
