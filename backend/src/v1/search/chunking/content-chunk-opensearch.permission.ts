import { defineRecipe } from '../../../common/permission/recipe';
import type { ContentChunkOpenSearchService } from './content-chunk-opensearch.service';

// Writes content chunks to OpenSearch. Workers only. (Trello RF4uCiqn)
export const contentChunkOpenSearchRecipe = defineRecipe<
  unknown,
  ContentChunkOpenSearchService
>({
  methods: {
    indexChunks: { system: 'content indexing' },
    deleteChunksByContentId: { system: 'content deletion' },
  },
});
