import { defineRecipe } from '../../../common/permission/recipe';
import type { ContentChunkIndexerService } from './content-chunk-indexer.service';

// Builds the chunk index for content. Workers only. (Trello RF4uCiqn)
export const contentChunkIndexerRecipe = defineRecipe<
  unknown,
  ContentChunkIndexerService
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
