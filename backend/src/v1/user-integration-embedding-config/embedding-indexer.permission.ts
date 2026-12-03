import { defineRecipe } from '../../common/permission/recipe';
import type { EmbeddingIndexerService } from './embedding-indexer.service';

// Builds embeddings for content. Workers only. (Trello RF4uCiqn)
export const embeddingIndexerRecipe = defineRecipe<
  unknown,
  EmbeddingIndexerService
>({
  methods: {
    indexOne: { system: 'embedding indexing' },
    deleteOne: { system: 'embedding deletion' },
    reindexPage: { system: 'the reindex processor' },
  },
});
