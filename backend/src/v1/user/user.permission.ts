import { defineRecipe } from '../../common/permission/recipe';

import { UserEntity } from './entities/user.entity';
import type { UserService } from './user.service';

// Accounts. The row is the person, so its id is what "self" and "members" point
// at. (Trello RF4uCiqn)
export const userRecipe = defineRecipe<UserEntity, UserService>({
  resource: 'user',
  entity: UserEntity,
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // user.createOne in some organization or team.
    // Anyone holding user.createOne can add an account; it joins the default
    // organization
    createOne: { values: {} },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    createOneForInvitation: {
      internal: 'InvitationService.acceptOne, once it has found the invitation',
    },
    // No restriction: this runs without a caller (see the reason).
    createBootstrap: { open: 'first run only; refused once any user exists' },
    // No restriction: this runs without a caller (see the reason).
    readBootstrapStatus: { open: 'first run, before anyone exists' },
    // Includes rows whose id is you, if you hold user.readMany on any team. With
    // user.readMany.others on a team, also everyone in that team's organization:
    // the people directory, so admins can find who to add (Trello 8rgMr2wW).
    // Every other row is left out, and without the grant no rows match.
    readMany: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose id is you, if you hold user.readOne on any team. With
    // user.readOne.others on a team, also everyone in that team's organization:
    // the people directory, so admins can find who to add (Trello 8rgMr2wW).
    // Every other row is left out, and without the grant no rows match.
    readOne: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Only your own rows, with no grant needed: includes rows whose id is you
    // and nothing else.
    readOneMe: { own: 'id' },
    // Includes rows whose id is you, if you hold user.updateOne in any
    // organization or team. With user.updateOne.others on an organization, also
    // rows whose id is any member of it; on a team, only that team's members.
    // Every other row is left out, and without the grant no rows match. The row
    // to change is looked up through this filter, so a row outside it is "not
    // found".
    updateOne: { rows: { field: 'id', is: 'self', withOthers: 'members' } },
    // Includes rows whose id is you, if you hold user.deleteOne in any
    // organization or team. With user.deleteOne.others on an organization, also
    // rows whose id is any member of it; on a team, only that team's members.
    // Every other row is left out, and without the grant no rows match. The row
    // to change is looked up through this filter, so a row outside it is "not
    // found".
    deleteOne: { rows: { field: 'id', is: 'self', withOthers: 'members' } },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    updatePassword: { system: 'the user:update-password command' },
  },
});
