import { defineRecipe } from '../../common/permission/recipe';

import { UserEntity } from './entities/user.entity';
import type { UserService } from './user.service';

// Accounts. The row is the person, so its id is what "self" and "members" point
// at. (Trello RF4uCiqn)
export const userRecipe = defineRecipe<UserEntity, UserService>({
  resource: 'user',
  entity: UserEntity,
  methods: {
    // Anyone holding user.createOne can add an account; it joins the default
    // organization
    createOne: { values: {} },
    createBootstrap: { open: 'first run only; refused once any user exists' },
    readBootstrapStatus: { open: 'first run, before anyone exists' },
    readMany: { rows: { field: 'id', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'id', is: 'self', withOthers: 'members' } },
    readOneMe: { own: 'id' },
    updateOne: { rows: { field: 'id', is: 'self', withOthers: 'members' } },
    deleteOne: { rows: { field: 'id', is: 'self', withOthers: 'members' } },
    updatePassword: { system: 'the user:update-password command' },
  },
});
