import { ApiClient, ApiError } from '../../_base/http';

const PAGE_SIZE = 1000;

export interface PaperlessDocument {
  id: number;
  title: string;
  content: string; // The text Paperless-ngx read, with OCR for scans
  created: string; // The document's own date
  modified: string;
  original_file_name: string | null;
  mime_type?: string;
  page_count?: number | null;
  correspondent: number | null;
  document_type: number | null;
  tags: number[];
  notes?: { note: string }[];
}

interface Page<T> {
  results: T[];
  next: string | null;
}

/** Every document's id and when it last changed, without its text. */
export function listVersions(
  client: ApiClient,
): Promise<Pick<PaperlessDocument, 'id' | 'modified'>[]> {
  return listAll(client, '/api/documents/', { fields: 'id,modified' });
}

/** The documents with these ids, leaving out ones that no longer exist. */
export function readDocuments(
  client: ApiClient,
  ids: number[],
): Promise<PaperlessDocument[]> {
  return listAll(client, '/api/documents/', { id__in: ids.join(',') });
}

/** These ids' names. Empty when the token's user may not see them. */
export async function readNames(
  client: ApiClient,
  kind: 'correspondents' | 'document_types' | 'tags',
  ids: number[],
): Promise<Map<number, string>> {
  if (ids.length === 0) {
    return new Map();
  }
  try {
    const items = await listAll<{ id: number; name: string }>(
      client,
      `/api/${kind}/`,
      { id__in: [...new Set(ids)].join(',') },
    );
    return new Map(
      items.map((item) => {
        return [item.id, item.name];
      }),
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return new Map();
    }
    throw error;
  }
}

async function listAll<T>(
  client: ApiClient,
  path: string,
  query: Record<string, string>,
): Promise<T[]> {
  const items: T[] = [];
  let hasMore = true;
  for (let page = 1; hasMore; page++) {
    const { results, next } = await client.getJson<Page<T>>(path, {
      ...query,
      ordering: 'id',
      page_size: PAGE_SIZE,
      page,
    });
    items.push(...results);
    // `next` itself can name an address only the server can reach
    hasMore = Boolean(next);
  }
  return items;
}
