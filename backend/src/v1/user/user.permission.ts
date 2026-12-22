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
    // user.createOne in the organization the account joins. The service also
    // requires organizationUser.createOne there (and teamUser.createOne for a
    // team other than Main), so an account can't land where you couldn't add
    // someone yourself.
    createOne: { values: { organizationId: 'organizations' } },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    createOneInDefault: {
      system:
        'the user:create command; the account joins the default organization',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    createOneForInvitation: {
      internal: 'InvitationService.acceptOne, once it has found the invitation',
    },
    // No restriction: this runs without a caller (see the reason).
    createBootstrap: { open: 'first run only; refused once any user exists' },
    // No restriction: this runs without a caller (see the reason).
    readBootstrapStatus: { open: 'first run, before anyone exists' },
    // Includes rows whose id is you, if you hold user.readMany in any
    // organization. With user.readMany.others, also everyone in the
    // organizations where you hold it: the people directory, so admins can find
    // who to add (Trello 8rgMr2wW). Every other row is left out, and without
    // the grant no rows match.
    readMany: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose id is you, if you hold user.readOne in any
    // organization. With user.readOne.others, also everyone in the
    // organizations where you hold it: the people directory, so admins can find
    // who to add (Trello 8rgMr2wW). Every other row is left out, and without
    // the grant no rows match.
    readOne: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Only your own rows, with no grant needed: includes rows whose id is you
    // and nothing else.
    readOneMe: { own: 'id' },
    // Includes rows whose id is you, if you hold user.updateOne in any
    // organization. With user.updateOne.others in an organization, also rows
    // whose id is any member of it. Every other row is left out, and without
    // the grant no rows match. The row to change is looked up through this
    // filter, so a row outside it is "not found".
    updateOne: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose id is you, if you hold user.deleteOne in any
    // organization. With user.deleteOne.others in an organization, also rows
    // whose id is any member of it. Every other row is left out, and without
    // the grant no rows match. The row to change is looked up through this
    // filter, so a row outside it is "not found".
    deleteOne: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    updatePassword: { system: 'the user:update-password command' },
  },
});
