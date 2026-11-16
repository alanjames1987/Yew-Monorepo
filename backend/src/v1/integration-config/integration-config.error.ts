export class IntegrationConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`Integration config with id '${id}' not found`);
    this.name = 'integrationConfig.notFound';
  }
}

// Thrown when creating a config for an (userId, integrationDomain) pair that
// already has one - the pair is unique, so the caller should update the
// existing row instead.
export class IntegrationConfigAlreadyExistsError extends Error {
  constructor(public integrationDomain: string) {
    super(
      `Integration config for integrationDomain '${integrationDomain}' already exists`,
    );
    this.name = 'integrationConfig.alreadyExists';
  }
}
