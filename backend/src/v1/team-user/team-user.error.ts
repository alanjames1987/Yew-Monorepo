export class TeamUserNotFoundError extends Error {
  constructor(public id: string) {
    super(`Team member with id '${id}' not found`);
    this.name = 'teamUser.notFound';
  }
}

export class TeamUserAlreadyExistsError extends Error {
  constructor() {
    super('This person is already on the team');
    this.name = 'teamUser.alreadyExists';
  }
}

export class TeamUserNotInOrganizationError extends Error {
  constructor() {
    super("This person is not in the team's organization");
    this.name = 'teamUser.notInOrganization';
  }
}
