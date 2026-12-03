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
    createOne: { open: 'logging in' },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
  },
});
