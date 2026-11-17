// Thrown by claim() when the search_query the caller wants to attach an answer
// to does not exist (deleted, or never recorded).
export class AgentOutputSearchQueryNotFoundError extends Error {
  constructor(public searchQueryId: string) {
    super(`Search query with id '${searchQueryId}' not found`);
    this.name = 'agentOutput.searchQueryNotFound';
  }
}

// Thrown by claim() when an agent_output already exists for the given
// search_query - either found by the explicit pre-check or caught as a unique
// constraint violation on insert (race backstop). One answer per search.
export class AgentOutputAlreadyExistsError extends Error {
  constructor(public searchQueryId: string) {
    super(`An agent output already exists for search query '${searchQueryId}'`);
    this.name = 'agentOutput.alreadyExists';
  }
}
