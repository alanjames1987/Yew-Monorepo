import { error, json } from '@sveltejs/kit';

import {
  createSearch,
  readResults,
  readSearchQueryId,
} from '#lib/server/canknowpy.js';
import type { RequestHandler } from './$types';

const PER_PAGE = 10;

// GET ?q=... starts a new search (POST /v1/search-query, then its first
// page). GET ?searchQueryId=...&page=N pages through an existing one.
export const GET: RequestHandler = async ({ url, getClientAddress }) => {
  const clientIp = getClientAddress();
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  let searchQueryId: string;

  if (url.searchParams.has('searchQueryId')) {
    searchQueryId = readSearchQueryId(url);
  } else {
    const q = (url.searchParams.get('q') ?? '').trim();
    if (!q || q.length > 500) {
      throw error(400, 'Ask a question between 1 and 500 characters long');
    }
    searchQueryId = await createSearch(q, clientIp);
  }

  const { total, results } = await readResults(
    searchQueryId,
    (page - 1) * PER_PAGE,
    PER_PAGE,
    clientIp,
  );
  return json({ searchQueryId, page, perPage: PER_PAGE, total, results });
};
