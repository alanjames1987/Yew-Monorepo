export class InvitationNotFoundError extends Error {
  constructor(public id: string) {
    super(`Invitation with id '${id}' not found`);
    this.name = 'invitation.notFound';
  }
}

// They're already in the organization: put them on the team instead
export class InvitationAlreadyMemberError extends Error {
  constructor(public email: string) {
    super(
      `${email} is already in this organization. Add them to the team instead of inviting them.`,
    );
    this.name = 'invitation.alreadyMember';
  }
}

// Links last a week, so an old one found later doesn't still let someone in
export class InvitationExpiredError extends Error {
  constructor(public id: string) {
    super('This invitation has expired. Ask for a new one.');
    this.name = 'invitation.expired';
  }
}

// Only the person invited can accept: the account's email has to be the one
// the invitation was sent to
export class InvitationEmailMismatchError extends Error {
  constructor() {
    super(
      "This invitation is for a different email address than the one you're logged in with.",
    );
    this.name = 'invitation.emailMismatch';
  }
}

// The team isn't in the organization the invitation is for
export class InvitationTeamNotFoundError extends Error {
  constructor(public teamId: string) {
    super(`Team with id '${teamId}' not found in that organization`);
    this.name = 'invitation.teamNotFound';
  }
}
