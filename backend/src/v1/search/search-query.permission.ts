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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // Only for yourself, with no grant needed: the new row's userId must be
    // you, or the write is refused.
    // Saving your own search needs no grant
    createOne: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    // Only ever your own search, right after it runs
    setTopResultsIfEmpty: { own: 'userId' },
    // Includes rows whose userId is you, if you hold searchQuery.read in any
    // organization. With searchQuery.read.others in an organization, also
    // rows whose userId is any member of it. Every other row is left out, and
    // without the grant no rows match.
    readOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold searchQuery.read in
    // any organization. With searchQuery.read.others in an organization,
    // also rows whose userId is any member of it. Every other row is left out,
    // and without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
  },
});
