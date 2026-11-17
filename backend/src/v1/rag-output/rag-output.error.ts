// Thrown by claim() when the search_query being summarized does not exist -
// there's nothing to attach a rag_output to.
export class RagOutputSearchQueryNotFoundError extends Error {
  constructor(public searchQueryId: string) {
    super(`Search query with id '${searchQueryId}' not found`);
    this.name = 'ragOutput.searchQueryNotFound';
  }
}

// Thrown by claim() when a rag_output already exists for the search_query -
// the one-per-search guard. Raised both by the up-front existence check and,
// as a race backstop, by catching the UNIQUE violation on insert.
export class RagOutputAlreadyExistsError extends Error {
  constructor(public searchQueryId: string) {
    super(`A rag output already exists for search query '${searchQueryId}'`);
    this.name = 'ragOutput.alreadyExists';
  }
}
