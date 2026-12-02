export class OrganizationNotFoundError extends Error {
  constructor(public id: string) {
    super(`Organization with id '${id}' not found`);
    this.name = 'organization.notFound';
  }
}
