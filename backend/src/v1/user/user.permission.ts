import { defineRecipe } from '../../common/permission/recipe';

import { UserEntity } from './entities/user.entity';
import type { UserService } from './user.service';

// Accounts. The row is the person, so its id is what "self" and "members" point
// at. (Trello RF4uCiqn)
export const userRecipe = defineRecipe<UserEntity, UserService>({
  resource: 'user',
  entity: UserEntity,
  methods: {
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    createOneInDefault: {
      system:
        'the user:create command; the account joins the default organization',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    createOneForInvitation: {
      internal: 'InvitationService.signUpOne, once it has found the invitation',
    },
    // No restriction: this runs without a caller (see the reason).
    signUp: {
      open: 'signing up; refused after first run unless ALLOW_SIGNUP is on',
    },
    // No restriction: this runs without a caller (see the reason).
    readSignUpStatus: { open: 'the sign-up and login pages, before login' },
    // Includes rows whose id is you, if you hold user.read in any
    // organization. With user.read.others, also everyone in the
    // organizations where you hold it: the people directory, so admins can find
    // who to add (Trello 8rgMr2wW). Every other row is left out, and without
    // the grant no rows match.
    readMany: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose id is you, if you hold user.read in any
    // organization. With user.read.others, also everyone in the
    // organizations where you hold it: the people directory, so admins can find
    // who to add (Trello 8rgMr2wW). Every other row is left out, and without
    // the grant no rows match.
    readOne: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Only your own rows, with no grant needed: includes rows whose id is you
    // and nothing else.
    readOneMe: { own: 'id' },
    // Includes rows whose id is you, if you hold user.update in any
    // organization. With user.update.others in an organization, also rows
    // whose id is any member of it. Every other row is left out, and without
    // the grant no rows match. The row to change is looked up through this
    // filter, so a row outside it is "not found".
    updateOne: {
      rows: { field: 'id', is: 'self', withOthers: 'organization' },
    },
    // Only your own account, if you hold user.delete: nobody can delete
    // someone else's, since it owns their own organization (Trello
    // BKWs6MvD). Admins remove people from their organization instead. Any
    // other row is "not found".
    deleteOne: {
      rows: { field: 'id', is: 'self' },
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    updatePassword: { system: 'the user:update-password command' },
  },
});
