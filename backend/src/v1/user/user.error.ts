export const ERROR_CODES = {
  NOT_FOUND: 'user.notFound',
  ALREADY_EXISTS: 'user.alreadyExists',
  FIRST_USER_ALREADY_CREATED: 'user.firstUserAlreadyCreated',
  INVALID_CREDENTIALS: 'user.invalidCredentials',
} as const;

export class UserNotFoundError extends Error {
  constructor(public id: string) {
    super(`User with id '${id}' not found`);
    this.name = 'user.notFoundError';
  }
}

export class UserEmailNotFoundError extends Error {
  constructor(public email: string) {
    super(`User with email '${email}' not found`);
    this.name = 'user.emailNotFoundError';
  }
}

export class UserAlreadyExistsError extends Error {
  constructor(public email: string) {
    super(`User with email '${email}' already exists`);
    this.name = 'user.alreadyExistsError';
  }
}

// After first run, sign-up is closed unless ALLOW_SIGNUP is on: joining is
// by invitation (Trello BKWs6MvD)
export class UserSignUpClosedError extends Error {
  constructor() {
    super('Sign-up is closed on this server. Ask for an invitation.');
    this.name = 'user.signUpClosed';
  }
}

export class UserInvalidCredentialsError extends Error {
  constructor() {
    super('Invalid credentials provided');
    this.name = 'user.invalidCredentialsError';
  }
}

// They own an organization, which can't be left without an owner
export class UserOwnsOrganizationError extends Error {
  constructor() {
    super(
      'This account owns an organization. Transfer ownership before deleting it.',
    );
    this.name = 'user.ownsOrganization';
  }
}
