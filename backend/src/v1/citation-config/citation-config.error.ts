export class CitationConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`Citation config with id '${id}' not found`);
    this.name = 'citationConfig.notFound';
  }
}

// Thrown when validateReranker()'s test request fails (wrong API key,
// unknown model, unreachable base URL, missing model). Surfaces the raw
// provider/HTTP error, same as RagConfigValidationFailedError.
export class CitationConfigValidationFailedError extends Error {
  constructor(public reason: string) {
    super(`Citation config validation failed: ${reason}`);
    this.name = 'citationConfig.validationFailed';
  }
}
