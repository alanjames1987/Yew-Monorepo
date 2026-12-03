import { defineRecipe } from '../../common/permission/recipe';
import type { EmbeddingIndexerService } from './embedding-indexer.service';

// Builds embeddings for content. Workers only. (Trello RF4uCiqn)
export const embeddingIndexerRecipe = defineRecipe<
  unknown,
  EmbeddingIndexerService
>({
  methods: {
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    indexOne: { system: 'embedding indexing' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    deleteOne: { system: 'embedding deletion' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    reindexPage: { system: 'the reindex processor' },
  },
});
