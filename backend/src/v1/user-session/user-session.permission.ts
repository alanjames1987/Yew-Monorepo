import { defineRecipe } from '../../common/permission/recipe';

import { UserSessionEntity } from './entities/user-session.entity';
import type { UserSessionService } from './user-session.service';

// Sessions belong to the user who logged in. (Trello RF4uCiqn)
export const userSessionRecipe = defineRecipe<
  UserSessionEntity,
  UserSessionService
>({
  resource: 'userSession',
  entity: UserSessionEntity,
  methods: {
    // No restriction: this runs without a caller (see the reason).
    createOne: { open: 'logging in' },
    // Includes rows whose userId is you, if you hold userSession.readOne in any
    // organization or team. With userSession.readOne.others on an organization,
    // also rows whose userId is any member of it; on a team, only that team's
    // members. Every other row is left out, and without the grant no rows
    // match.
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold userSession.readMany in
    // any organization or team. With userSession.readMany.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold userSession.deleteOne in
    // any organization or team. With userSession.deleteOne.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match. The row to change is looked up through this filter, so a
    // row outside it is "not found".
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
