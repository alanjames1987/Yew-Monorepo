export class OrganizationNotFoundError extends Error {
  constructor(public id: string) {
    super(`Organization with id '${id}' not found`);
    this.name = 'organization.notFound';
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

// Every account owns at least one organization, so nobody is ever left in
// none (Trello BKWs6MvD). Handing over the last one you own would break that.
export class OrganizationLastOwnedError extends Error {
  constructor() {
    super(
      'This is the only organization you own. Create another one before handing this one over.',
    );
    this.name = 'organization.lastOwned';
  }
}
