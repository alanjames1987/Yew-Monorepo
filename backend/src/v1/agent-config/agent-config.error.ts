export class AgentConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`Agent config with id '${id}' not found`);
    this.name = 'agentConfig.notFound';
  }
}

// Thrown when buildChatModel() can't construct an adapter from the
// submitted provider/credentials/config (unsupported provider, missing
// model or API key). Surfaces the raw LangChain error, same as
// EmbeddingConfigValidationFailedError.
export class AgentConfigValidationFailedError extends Error {
  constructor(public reason: string) {
    super(`Agent config validation failed: ${reason}`);
    this.name = 'agentConfig.validationFailed';
  }
}
