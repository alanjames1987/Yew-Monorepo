import { defineRecipe } from '../../common/permission/recipe';

import { SearchQueryEntity } from './entities/search-query.entity';
import type { SearchQueryService } from './search-query.service';

// Search history belongs to the user who searched. (Trello RF4uCiqn)
export const searchQueryRecipe = defineRecipe<
  SearchQueryEntity,
  SearchQueryService
>({
  resource: 'searchQuery',
  entity: SearchQueryEntity,
  methods: {
    // Saving your own search needs no grant
    createOne: { own: 'userId' },
    // Only ever your own search, right after it runs
    setTopResultsIfEmpty: { own: 'userId' },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
