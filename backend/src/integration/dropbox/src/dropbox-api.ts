import { OAuthClient, OAuthProvider } from '../../_base/oauth';

const API = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';

export const DROPBOX: OAuthProvider = {
  name: 'Dropbox',
  authorizeUrl: 'https://www.dropbox.com/oauth2/authorize',
  tokenUrl: 'https://api.dropboxapi.com/oauth2/token',
  scopes: ['account_info.read', 'files.metadata.read', 'files.content.read'],
  // Without this, Dropbox gives no refresh token
  authorizeParams: { token_access_type: 'offline' },
};

export interface DropboxEntry {
  '.tag': 'file' | 'folder' | 'deleted';
  name: string;
  path_display: string;
  size?: number;
  server_modified?: string;
  // False for Paper docs and other files that can only be exported
  is_downloadable?: boolean;
}

/** Everything in one folder. `''` is the root. */
export async function listFolder(
  client: OAuthClient,
  path: string,
): Promise<DropboxEntry[]> {
  const entries: DropboxEntry[] = [];
  let page = await call<{
    entries: DropboxEntry[];
    cursor: string;
    has_more: boolean;
  }>(client, '/files/list_folder', { path, recursive: false, limit: 2000 });
  entries.push(...page.entries);
  while (page.has_more) {
    page = await call(client, '/files/list_folder/continue', {
      cursor: page.cursor,
    });
    entries.push(...page.entries);
  }
  return entries;
}

/** A file's bytes, or null when it's larger than maxBytes. */
export async function downloadFile(
  client: OAuthClient,
  path: string,
  maxBytes: number,
): Promise<{ bytes: Buffer; modifiedAt?: Date } | null> {
  const response = await client.request(`${CONTENT}/files/download`, {
    method: 'POST',
    headers: { 'Dropbox-API-Arg': headerJson({ path }) },
  });
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const result = JSON.parse(
    response.headers.get('dropbox-api-result') ?? '{}',
  ) as DropboxEntry;
  return {
    bytes: Buffer.from(await response.arrayBuffer()),
    modifiedAt: result.server_modified
      ? new Date(result.server_modified)
      : undefined,
  };
}

export async function readAccount(client: OAuthClient): Promise<unknown> {
  const response = await client.request(`${API}/users/get_current_account`, {
    method: 'POST',
  });
  return response.json();
}

async function call<T>(
  client: OAuthClient,
  endpoint: string,
  body: object,
): Promise<T> {
  const response = await client.request(`${API}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await response.json()) as T;
}

/** JSON for a header, which can only hold ASCII. */
export function headerJson(value: object): string {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (character) => {
    return `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`;
  });
}
