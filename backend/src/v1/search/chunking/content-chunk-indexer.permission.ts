import { defineRecipe } from '../../../common/permission/recipe';
import type { ContentChunkIndexerService } from './content-chunk-indexer.service';

// Builds the chunk index for content. Workers only. (Trello RF4uCiqn)
export const contentChunkIndexerRecipe = defineRecipe<
  unknown,
  ContentChunkIndexerService
>({
  methods: {
    indexOne: { system: 'content indexing' },
    deleteOne: { system: 'content deletion' },
  },
});
