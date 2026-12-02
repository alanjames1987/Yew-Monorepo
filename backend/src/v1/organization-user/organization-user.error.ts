export class OrganizationUserNotFoundError extends Error {
  constructor(public id: string) {
    super(`Organization member with id '${id}' not found`);
    this.name = 'organizationUser.notFound';
  }
}

export class OrganizationUserAlreadyExistsError extends Error {
  constructor() {
    super('This person is already in the organization');
    this.name = 'organizationUser.alreadyExists';
  }
}

// The organization or the user doesn't exist (or the account was deleted).
export class OrganizationUserInvalidError extends Error {
  constructor() {
    super('The organization or user does not exist');
    this.name = 'organizationUser.invalid';
  }
}
