export class EmbeddingConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`Embedding config with id '${id}' not found`);
    this.name = 'embeddingConfig.notFound';
  }
}

export class UnsupportedEmbeddingProviderError extends Error {
  constructor(public provider: string) {
    super(`Unsupported embedding provider '${provider}'`);
    this.name = 'embeddingConfig.unsupportedProvider';
  }
}

// Thrown when the embedQuery('ok') validation call fails - surfaces the
// raw provider/SDK error rather than a polished message, deliberately
// (see plans/advanced-search-vector-embeddings.md "Validation on save
// doubles as dimension discovery" - acceptable for an internal tool).
export class EmbeddingConfigValidationFailedError extends Error {
  constructor(public reason: string) {
    super(`Embedding config validation failed: ${reason}`);
    this.name = 'embeddingConfig.validationFailed';
  }
}
