export class RagConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`RAG config with id '${id}' not found`);
    this.name = 'ragConfig.notFound';
  }
}

// Thrown when buildChatModel() can't construct an adapter from the
// submitted provider/credentials/config (unsupported provider, missing
// model or API key). Surfaces the raw LangChain error, same as
// EmbeddingConfigValidationFailedError.
export class RagConfigValidationFailedError extends Error {
  constructor(public reason: string) {
    super(`RAG config validation failed: ${reason}`);
    this.name = 'ragConfig.validationFailed';
  }
}
