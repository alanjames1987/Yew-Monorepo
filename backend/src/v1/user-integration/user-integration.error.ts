export class UserIntegrationNotFoundError extends Error {
  constructor(public id: string) {
    super(`User integration with id '${id}' not found`);
    this.name = 'userIntegration.notFound';
  }
}

// Thrown when creating a user-integration for an integrationDomain that isn't a
// registered integration plugin (khjI4t4g). The OAuth create path validates the
// domain via the loaded manifest; this covers the direct POST create path.
export class UserIntegrationDomainNotFoundError extends Error {
  constructor(public integrationDomain: string) {
    super(`Integration domain '${integrationDomain}' is not registered`);
    this.name = 'userIntegration.domainNotFound';
  }
}

export class UserIntegrationAlreadyExistsError extends Error {
  constructor(
    public userId: string,
    public integrationDomain: string,
  ) {
    super(
      `User integration already exists for user '${userId}' and integration '${integrationDomain}'`,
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
    public integrationDomain: string,
    public reason: string,
  ) {
    super(`Failed to connect to integration '${integrationDomain}': ${reason}`);
    this.name = 'userIntegration.connectionFailed';
  }
}

// Thrown when OAuth (or OAuth re-authentication) is asked of an integration
// that signs in another way, such as an access token. Its credentials are
// changed by updating the integration instead.
export class UserIntegrationOAuthNotSupportedError extends Error {
  constructor(public integrationDomain: string) {
    super(
      `Integration '${integrationDomain}' doesn't sign in with OAuth. Update its credentials instead.`,
    );
    this.name = 'userIntegration.oauthNotSupported';
  }
}
