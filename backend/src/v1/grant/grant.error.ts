export class GrantPlaceNotFoundError extends Error {
  constructor() {
    super('Organization or team not found');
    this.name = 'grant.placeNotFound';
  }
}

export class GrantNotMemberError extends Error {
  constructor() {
    super('This person is not in that organization or on that team');
    this.name = 'grant.notMember';
  }
}
