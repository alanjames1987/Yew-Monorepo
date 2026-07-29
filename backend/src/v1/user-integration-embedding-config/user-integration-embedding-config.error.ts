export class UserIntegrationEmbeddingConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`User integration embedding config with id '${id}' not found`);
    this.name = 'userIntegrationEmbeddingConfig.notFound';
  }
}

export class UserIntegrationEmbeddingConfigAlreadyExistsError extends Error {
  constructor(
    public userIntegrationId: string,
    public embeddingConfigId: string,
  ) {
    super(
      `Embedding config '${embeddingConfigId}' is already attached to user integration '${userIntegrationId}'`,
    );
    this.name = 'userIntegrationEmbeddingConfig.alreadyExists';
  }
}
