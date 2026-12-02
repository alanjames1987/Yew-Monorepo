export class TeamNotFoundError extends Error {
  constructor(public id: string) {
    super(`Team with id '${id}' not found`);
    this.name = 'team.notFound';
  }
}

export class TeamDefaultDeleteError extends Error {
  constructor(public id: string) {
    super('The default team cannot be deleted');
    this.name = 'team.defaultDelete';
  }
}
