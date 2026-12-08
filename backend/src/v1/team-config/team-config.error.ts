export class TeamConfigTeamNotFoundError extends Error {
  constructor(public teamId: string) {
    super(`Team with id '${teamId}' not found`);
    this.name = 'teamConfig.teamNotFound';
  }
}

// A config from another organization, or one that doesn't exist
export class TeamConfigInvalidConfigError extends Error {
  constructor(kind: string, id: string) {
    super(`The ${kind} config '${id}' isn't in this team's organization`);
    this.name = 'teamConfig.invalidConfig';
  }
}
