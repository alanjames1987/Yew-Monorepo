import { defineRecipe } from '../../common/permission/recipe';
import type { EmbeddingOpenSearchService } from './embedding-opensearch.service';

// Maintains embedding indexes in OpenSearch. Search narrows what it asks for
// before calling it. (Trello RF4uCiqn)
export const embeddingOpenSearchRecipe = defineRecipe<
  unknown,
  EmbeddingOpenSearchService
>({
  methods: {
    provisionIndex: {
      system: 'creating or changing an embedding config builds its index',
    },
    deleteIndex: { system: 'deleting an embedding config removes its index' },
    indexChunks: { system: 'the embedding indexer writes chunks' },
    deleteChunksByContentId: { system: 'content deletion removes its chunks' },
    deleteChunksByContentIds: { system: 'content deletion removes its chunks' },
    searchVector: {
      internal: 'SearchService, which narrows by integration ids first',
    },
  },
});
