export class RagConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`RAG config with id '${id}' not found`);
    this.name = 'ragConfig.notFound';
  }
}

// Thrown when validateChatModel()'s test request fails (wrong API key,
// unknown model, unreachable base URL, missing model). Surfaces the raw
// LangChain/provider error, same as EmbeddingConfigValidationFailedError.
export class RagConfigValidationFailedError extends Error {
  constructor(public reason: string) {
    super(`RAG config validation failed: ${reason}`);
    this.name = 'ragConfig.validationFailed';
  }
}
