export class AgentConfigNotFoundError extends Error {
  constructor(public id: string) {
    super(`Agent config with id '${id}' not found`);
    this.name = 'agentConfig.notFound';
  }
}

// Thrown when validateChatModel()'s test request fails (wrong API key,
// unknown model, unreachable base URL, missing model). Surfaces the raw
// LangChain/provider error, same as EmbeddingConfigValidationFailedError.
export class AgentConfigValidationFailedError extends Error {
  constructor(public reason: string) {
    super(`Agent config validation failed: ${reason}`);
    this.name = 'agentConfig.validationFailed';
  }
}
