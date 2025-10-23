export const ERROR_CODES = {
  NOT_FOUND: 'user.notFound',
  ALREADY_EXISTS: 'user.alreadyExists',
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

export class UserInvalidCredentialsError extends Error {
  constructor() {
    super('Invalid credentials provided');
    this.name = 'user.invalidCredentialsError';
  }
}
