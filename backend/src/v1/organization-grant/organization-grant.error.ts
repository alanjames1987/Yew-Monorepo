// The organization, or the person in it, is out of reach or doesn't exist:
// the same answer either way
export class OrganizationGrantNotFoundError extends Error {
  constructor(organizationId: string, userId: string) {
    super(`No member '${userId}' found in organization '${organizationId}'`);
    this.name = 'organizationGrant.notFound';
  }
}

// The owner always holds `*` (Trello pdbQfza6), so their grants can't change
export class OrganizationGrantOwnerError extends Error {
  constructor() {
    super(
      "The owner can always do everything. Transfer ownership to change the owner's permissions.",
    );
    this.name = 'organizationGrant.owner';
  }
}
