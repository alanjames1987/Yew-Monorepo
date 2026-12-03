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
    // Only for yourself, with no grant needed: the new row's userId must be
    // you, or the write is refused.
    // Saving your own search needs no grant
    createOne: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    // Only ever your own search, right after it runs
    setTopResultsIfEmpty: { own: 'userId' },
    // Includes rows whose userId is you, if you hold searchQuery.readOne in any
    // organization or team. With searchQuery.readOne.others on an organization,
    // also rows whose userId is any member of it; on a team, only that team's
    // members. Every other row is left out, and without the grant no rows
    // match.
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold searchQuery.readMany in
    // any organization or team. With searchQuery.readMany.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
