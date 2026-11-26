import type { Handle } from '@sveltejs/kit/hooks';

import { allow, limits } from '#lib/server/rate-limit.js';

const ROUTE_LIMITS = {
  '/api/search/results': limits.results,
  '/api/search/rag': limits.rag,
  '/api/search/agent': limits.agent,
} as const;

function tooMany(message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status: 429,
    headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
  });
}

export const handle: Handle = async ({ event, resolve }) => {
  const path = event.url.pathname as keyof typeof ROUTE_LIMITS;
  const limit = ROUTE_LIMITS[path];
  if (limit) {
    // Behind Traefik, adapter-node reads the visitor's address from
    // X-Forwarded-For (ADDRESS_HEADER / XFF_DEPTH in the Dockerfile).
    const ip = event.getClientAddress();
    if (!allow(`${path}:${ip}`, limit())) {
      return tooMany("You've asked a lot of questions. Try again in a bit.");
    }
    if (
      path === '/api/search/agent' &&
      !allow('agent:all', limits.agentDaily())
    ) {
      return tooMany(
        'The agent has answered all the questions it can for today. Search and summaries still work.',
      );
    }
  }
  return resolve(event);
};
