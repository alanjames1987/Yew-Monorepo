export class UserIntegrationNotFoundError extends Error {
  constructor(public id: string) {
    super(`User integration with id '${id}' not found`);
    this.name = 'userIntegration.notFound';
  }
}

export class UserIntegrationAlreadyExistsError extends Error {
  constructor(
    public userId: string,
    public integrationId: string,
  ) {
    super(
      `User integration already exists for user '${userId}' and integration '${integrationId}'`,
    );
    this.name = 'userIntegration.alreadyExists';
  }
}

export class UserIntegrationInvalidCredentialsError extends Error {
  constructor(public reason: string) {
    super(`Invalid credentials: ${reason}`);
    this.name = 'userIntegration.invalidCredentials';
  }
}

export class UserIntegrationInvalidConfigError extends Error {
  constructor(
    public field: string,
    public reason: string,
  ) {
    super(`Invalid configuration for field '${field}': ${reason}`);
    this.name = 'userIntegration.invalidConfig';
  }
}

export class UserIntegrationConnectionFailedError extends Error {
  constructor(
    public integrationId: string,
    public reason: string,
  ) {
    super(`Failed to connect to integration '${integrationId}': ${reason}`);
    this.name = 'userIntegration.connectionFailed';
  }
}
