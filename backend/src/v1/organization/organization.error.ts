export class OrganizationNotFoundError extends Error {
  constructor(public id: string) {
    super(`Organization with id '${id}' not found`);
    this.name = 'organization.notFound';
  }
}

export class OrganizationDefaultDeleteError extends Error {
  constructor(public id: string) {
    super('The default organization cannot be deleted');
    this.name = 'organization.defaultDelete';
  }
}
