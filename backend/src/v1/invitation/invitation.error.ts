export class InvitationNotFoundError extends Error {
  constructor(public id: string) {
    super(`Invitation with id '${id}' not found`);
    this.name = 'invitation.notFound';
  }
}

// Someone with this email already has an account: add them to the team
// instead
export class InvitationUserAlreadyExistsError extends Error {
  constructor(public email: string) {
    super(
      `${email} already has an account. Add them to the team instead of inviting them.`,
    );
    this.name = 'invitation.userAlreadyExists';
  }
}

// The team isn't in the organization the invitation is for
export class InvitationTeamNotFoundError extends Error {
  constructor(public teamId: string) {
    super(`Team with id '${teamId}' not found in that organization`);
    this.name = 'invitation.teamNotFound';
  }
}
