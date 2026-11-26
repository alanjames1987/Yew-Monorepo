import { readSearchQueryId, relayStream } from '$lib/server/yew';
import type { RequestHandler } from './$types';

// The summary for a search, streamed (GET /v1/search/rag).
export const GET: RequestHandler = ({ url, request }) =>
  relayStream('/v1/search/rag', readSearchQueryId(url), request.signal);
