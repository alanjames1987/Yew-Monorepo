export class RerankConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`Rerank config with id '${id}' not found`);
    this.name = 'rerankConfig.notFound';
  }
}

// Thrown when validateReranker()'s test request fails (wrong API key,
// unknown model, unreachable base URL, missing model). Surfaces the raw
// provider/HTTP error, same as RagConfigValidationFailedError.
export class RerankConfigValidationFailedError extends Error {
  constructor(public reason: string) {
    super(`Rerank config validation failed: ${reason}`);
    this.name = 'rerankConfig.validationFailed';
  }
}
