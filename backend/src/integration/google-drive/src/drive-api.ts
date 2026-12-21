import { ApiError } from '../../_base/http';
import { OAuthClient, OAuthProvider } from '../../_base/oauth';

const API_URL = 'https://www.googleapis.com/drive/v3';
const PAGE_SIZE = 1000; // The most Google allows

const FILE_FIELDS =
  'id,name,mimeType,size,modifiedTime,trashed,webViewLink,owners(displayName,emailAddress),lastModifyingUser(displayName,emailAddress)';

// The files the user owns, opened or was sent. Every shared drive is listed
// separately, by its own id.
export const MY_DRIVE = 'my-drive';

export const GOOGLE_DRIVE: OAuthProvider = {
  name: 'Google Drive',
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  scopes: ['https://www.googleapis.com/auth/drive.readonly'],
  // Google only sends a refresh token when it's asked for both of these
  authorizeParams: { access_type: 'offline', prompt: 'consent' },
};

export interface DriveUser {
  displayName?: string;
  emailAddress?: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string; // Google's own formats don't have one
  modifiedTime: string;
  trashed?: boolean;
  webViewLink?: string;
  owners?: DriveUser[]; // Not on files in a shared drive
  lastModifyingUser?: DriveUser;
}

export interface FilePage {
  files: DriveFile[];
  nextPageToken?: string;
  incompleteSearch?: boolean;
}

export interface ChangePage {
  changes: { fileId?: string; removed?: boolean; file?: DriveFile }[];
  nextPageToken?: string;
  newStartPageToken?: string; // On the last page only
}

export async function listSharedDriveIds(
  client: OAuthClient,
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await client.getJson<{
      drives?: { id: string }[];
      nextPageToken?: string;
    }>(`${API_URL}/drives`, { pageSize: 100, pageToken });
    ids.push(
      ...(page.drives ?? []).map((drive) => {
        return drive.id;
      }),
    );
    pageToken = page.nextPageToken;
  } while (pageToken);
  return ids;
}

export function listFiles(
  client: OAuthClient,
  drive: string,
  pageToken?: string,
): Promise<FilePage> {
  return client.getJson(`${API_URL}/files`, {
    ...driveQuery(drive),
    corpora: drive === MY_DRIVE ? 'user' : 'drive',
    q: "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
    pageSize: PAGE_SIZE,
    pageToken,
    fields: `nextPageToken,incompleteSearch,files(${FILE_FIELDS})`,
  });
}

/** Where to read changes from, for changes made after this call. */
export async function getChangeToken(
  client: OAuthClient,
  drive: string,
): Promise<string> {
  const { startPageToken } = await client.getJson<{ startPageToken: string }>(
    `${API_URL}/changes/startPageToken`,
    {
      driveId: drive === MY_DRIVE ? undefined : drive,
      supportsAllDrives: 'true',
    },
  );
  return startPageToken;
}

/** One page of changes, or null when Google no longer has them. */
export async function listChanges(
  client: OAuthClient,
  drive: string,
  pageToken: string,
): Promise<ChangePage | null> {
  try {
    return await client.getJson<ChangePage>(`${API_URL}/changes`, {
      ...driveQuery(drive),
      pageToken,
      pageSize: PAGE_SIZE,
      fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FILE_FIELDS}))`,
    });
  } catch (error) {
    if (error instanceof ApiError && [400, 404, 410].includes(error.status)) {
      return null;
    }
    throw error;
  }
}

/** One file, or null when it's gone or no longer shared with the user. */
export async function getFile(
  client: OAuthClient,
  id: string,
): Promise<DriveFile | null> {
  try {
    return await client.getJson<DriveFile>(fileUrl(id), {
      supportsAllDrives: 'true',
      fields: FILE_FIELDS,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function downloadFile(
  client: OAuthClient,
  id: string,
): Promise<Buffer> {
  return toBuffer(
    await client.request(`${fileUrl(id)}?alt=media&supportsAllDrives=true`),
  );
}

/** A Google Doc, Sheet or Slides file converted to another format. */
export async function exportFile(
  client: OAuthClient,
  id: string,
  mimeType: string,
): Promise<Buffer> {
  return toBuffer(
    await client.request(
      `${fileUrl(id)}/export?mimeType=${encodeURIComponent(mimeType)}`,
    ),
  );
}

function fileUrl(id: string): string {
  return `${API_URL}/files/${encodeURIComponent(id)}`;
}

function driveQuery(drive: string): Record<string, string> {
  if (drive === MY_DRIVE) {
    return {};
  }
  return {
    driveId: drive,
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  };
}

async function toBuffer(response: Response): Promise<Buffer> {
  return Buffer.from(await response.arrayBuffer());
}
