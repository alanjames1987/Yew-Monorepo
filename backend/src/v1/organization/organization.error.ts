export class OrganizationNotFoundError extends Error {
  constructor(public id: string) {
    super(`Organization with id '${id}' not found`);
    this.name = 'organization.notFound';
  }
}

export class OrganizationFirstOrganizationAlreadyCreatedError extends Error {
  constructor() {
    super('First organization has already been created');
    this.name = 'organization.firstOrganizationAlreadyCreated';
  }
}
