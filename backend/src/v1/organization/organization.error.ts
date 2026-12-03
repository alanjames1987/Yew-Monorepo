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

export class OrganizationNotOwnerError extends Error {
  constructor() {
    super('Only the owner can transfer the organization');
    this.name = 'organization.notOwner';
  }
}

export class OrganizationOwnerNotMemberError extends Error {
  constructor() {
    super('The new owner has to be a member of the organization');
    this.name = 'organization.ownerNotMember';
  }
}
