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

// Nobody changes their own permissions, admins included (Trello FE0TfPQU)
export class OrganizationGrantSelfError extends Error {
  constructor() {
    super("You can't change your own permissions. Ask another admin.");
    this.name = 'organizationGrant.self';
  }
}

// You can only give permissions you hold yourself (Trello FE0TfPQU)
export class OrganizationGrantNotHeldError extends Error {
  constructor(public readonly permissions: string[]) {
    super(
      `You can only give permissions you have yourself. You don't have: ${permissions.join(', ')}`,
    );
    this.name = 'organizationGrant.notHeld';
  }
}

// Only someone with `*` can take `*` away (Trello FE0TfPQU)
export class OrganizationGrantAdminError extends Error {
  constructor() {
    super('Only an admin can take admin away from someone.');
    this.name = 'organizationGrant.admin';
  }
}
