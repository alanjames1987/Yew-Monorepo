import { defineRecipe } from '../../common/permission/recipe';
import type { EmbeddingOpenSearchService } from './embedding-opensearch.service';

// Maintains embedding indexes in OpenSearch. Search narrows what it asks for
// before calling it. (Trello RF4uCiqn)
export const embeddingOpenSearchRecipe = defineRecipe<
  unknown,
  EmbeddingOpenSearchService
>({
  methods: {
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    provisionIndex: {
      system: 'creating or changing an embedding config builds its index',
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    deleteIndex: { system: 'deleting an embedding config removes its index' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    indexChunks: { system: 'the embedding indexer writes chunks' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    deleteChunksByContentId: { system: 'content deletion removes its chunks' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    deleteChunksByContentIds: { system: 'content deletion removes its chunks' },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    searchVector: {
      internal: 'SearchService, which narrows by integration ids first',
    },
  },
});
