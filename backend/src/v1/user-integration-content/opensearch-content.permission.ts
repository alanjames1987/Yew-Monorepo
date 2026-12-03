import { defineRecipe } from '../../common/permission/recipe';
import type { OpenSearchContentService } from './opensearch-content.service';

// Writes content to OpenSearch. Workers only. (Trello RF4uCiqn)
export const openSearchContentRecipe = defineRecipe<
  unknown,
  OpenSearchContentService
>({
  methods: {
    indexOne: { system: 'content indexing' },
    deleteOne: { system: 'content deletion' },
  },
});
