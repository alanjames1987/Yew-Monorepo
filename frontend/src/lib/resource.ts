import { config } from '$lib/config';
import { authenticatedFetch } from '$lib/api';

// Small request helpers shared by the organization and team pages.

const MAX_PAGE_SIZE = 100;

/** A single-row response: `{ result }`. */
export interface ApiOne<T> {
  result: T;
}

/** A list response: one page of `results` and the full count. */
export interface ApiMany<T> {
  results: T[];
  pagination: { total: number; skip?: number; limit?: number };
}

/**
 * Call the API and return the parsed body, typed as the caller says it is.
 * Nothing checks the shape at runtime. A 204 returns null.
 */
export async function apiRequest<T = unknown>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: object,
): Promise<T> {
  const response = await authenticatedFetch(
    `${config.BACKEND_URL}/v1/${path}`,
    {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    // validation errors arrive as a list of messages
    const message = Array.isArray(error?.message)
      ? error.message.join(', ')
      : error?.message;
    throw new Error(message || 'The request failed. Please try again.');
  }

  return (response.status === 204 ? null : response.json()) as T;
}

// Every row of a list endpoint, however many pages that takes.
export async function readAll<T>(
  resource: string,
  params: Record<string, string> = {},
): Promise<T[]> {
  const results: T[] = [];
  while (true) {
    const query = new URLSearchParams({
      ...params,
      skip: String(results.length),
      limit: String(MAX_PAGE_SIZE),
    });
    const data = await apiRequest<ApiMany<T>>(`${resource}?${query}`);
    results.push(...data.results);
    if (data.results.length === 0 || results.length >= data.pagination.total) {
      return results;
    }
  }
}
