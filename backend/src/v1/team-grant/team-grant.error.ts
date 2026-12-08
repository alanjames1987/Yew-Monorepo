export class TeamGrantTeamNotFoundError extends Error {
  constructor(public teamId: string) {
    super(`Team with id '${teamId}' not found`);
    this.name = 'teamGrant.teamNotFound';
  }
}
