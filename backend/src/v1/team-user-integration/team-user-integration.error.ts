export class TeamUserIntegrationNotFoundError extends Error {
  constructor(public id: string) {
    super(`Shared integration with id '${id}' not found`);
    this.name = 'teamUserIntegration.notFound';
  }
}

// Only an integration's owner can share it, and only with a team in an
// organization they're in
export class TeamUserIntegrationInvalidError extends Error {
  constructor() {
    super(
      'You can only share your own integrations, with teams in your organizations',
    );
    this.name = 'teamUserIntegration.invalid';
  }
}

export class TeamUserIntegrationAlreadyExistsError extends Error {
  constructor() {
    super('This integration is already shared with that team');
    this.name = 'teamUserIntegration.alreadyExists';
  }
}
