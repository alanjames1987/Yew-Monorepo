// Thrown when the summarizing call to a rag_config's provider fails
// (wrong API key, outage, timeout, unknown model). Caught inside
// SearchSummaryService and logged - the endpoint still returns 200 with
// a "failed from N results" status, since the search itself succeeded.
export class RagSummaryFailedError extends Error {
  constructor(
    public ragConfigId: string,
    public reason: string,
  ) {
    super(
      `Failed to summarize search results with RAG config '${ragConfigId}': ${reason}`,
    );
    this.name = 'search.ragSummaryFailed';
  }
}
