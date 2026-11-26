import { readSearchQueryId, relayStream } from '$lib/server/yew';
import type { RequestHandler } from './$types';

// The agent's answer for a search, streamed (GET /v1/search/agent).
export const GET: RequestHandler = ({ url, request }) =>
  relayStream('/v1/search/agent', readSearchQueryId(url), request.signal);
