import { defineRecipe } from '../../common/permission/recipe';

import { InvitationEntity } from './entities/invitation.entity';
import type { InvitationService } from './invitation.service';

// Invitations: the only way into an organization. The invitee says yes,
// signing up first if they have no account (Trello BKWs6MvD).
export const invitationRecipe = defineRecipe<
  InvitationEntity,
  InvitationService
>({
  resource: 'invitation',
  entity: InvitationEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // invitation.create in the organization the invitation is for. The
    // service also requires organizationUser.create and teamUser.create
    // there, so an invitation can't put someone where you couldn't put them
    // yourself.
    createOne: {
      values: { organizationId: 'organizations', createdByUserId: 'self' },
    },
    // Includes invitations you created, if you hold invitation.read in any
    // organization. With invitation.read.others, also those created by
    // anyone in the organizations where you hold it. Every other row is left
    // out.
    readMany: {
      rows: {
        field: 'createdByUserId',
        is: 'self',
        withOthers: 'organization',
      },
    },
    // Includes invitations you created, if you hold invitation.read in any
    // organization. With invitation.read.others, also those created by
    // anyone in the organizations where you hold it. Every other row is left
    // out.
    readOne: {
      rows: {
        field: 'createdByUserId',
        is: 'self',
        withOthers: 'organization',
      },
    },
    // Revoking. Includes invitations you created, if you hold
    // invitation.delete in any organization. With
    // invitation.delete.others, also those created by anyone in the
    // organizations where you hold it. The row is looked up through this
    // filter, so a row outside it is "not found".
    deleteOne: {
      rows: {
        field: 'createdByUserId',
        is: 'self',
        withOthers: 'organization',
      },
    },
    // No restriction: this runs without a caller (see the reason).
    readOneForSignUp: {
      open: 'the invite page, before the invitee logs in; the unguessable id is the credential',
    },
    // No restriction: this runs without a caller (see the reason).
    signUpOne: {
      open: 'signing up from an invite link; the unguessable id is the credential',
    },
    // No restriction: this runs without a caller (see the reason).
    acceptOne: {
      open: 'the invitee saying yes: the unguessable id, plus being logged in as the invited email, which the service checks',
    },
    // No restriction: this runs without a caller (see the reason).
    declineOne: {
      open: 'the invitee saying no: the unguessable id, plus being logged in as the invited email, which the service checks',
    },
  },
});
