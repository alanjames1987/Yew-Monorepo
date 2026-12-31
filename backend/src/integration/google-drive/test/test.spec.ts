import { readFileSync } from 'fs';
import { join } from 'path';

import {
  GoogleDriveIntegration,
  GoogleDriveTask,
  GoogleDriveTaskResult,
} from '../src/main';
import {
  BaseTaskOutput,
  ContentState,
  CredentialRefresher,
} from '../../_base/main';

// A small in-memory Google Drive answers every request. It stands in for the
// real API, so these tests can't catch a wrong assumption about it.

const DOC = 'application/vnd.google-apps.document';
const SHEET = 'application/vnd.google-apps.spreadsheet';
const FIXTURES = join(__dirname, '../../../../test/fixtures/file-text');
const integrationConfig = { clientId: 'client', clientSecret: 'secret' };

interface FakeFile {
  id: string;
  name: string;
  mimeType: string;
  drive?: string;
  modifiedTime?: string;
  trashed?: boolean;
  size?: string;
  content?: string | Buffer;
  forbidden?: string;
}

describe('GoogleDriveIntegration', () => {
  let files: FakeFile[];
  let sharedDrives: string[];
  let changes: Record<string, unknown>[];
  let validToken: string;
  let requests: string[];
  let overrides: Record<string, () => Response>;
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    files = [];
    sharedDrives = [];
    changes = [];
    validToken = 'token-1';
    requests = [];
    overrides = {};
    saved = new Map();
    syncState = {};
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      return answer(new URL(String(input)), init);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function describeFile(file: FakeFile): Record<string, unknown> {
    const { id, name, mimeType, trashed, size } = file;
    return {
      id,
      name,
      mimeType,
      trashed: Boolean(trashed),
      size,
      modifiedTime: file.modifiedTime ?? '2026-01-01T00:00:00.000Z',
      webViewLink: `https://docs.google.com/${id}`,
      owners: [{ displayName: 'Ada L', emailAddress: 'Ada@Example.com' }],
    };
  }

  function answer(url: URL, init?: RequestInit): Response {
    requests.push(`${url.pathname}${url.search}`);
    if (url.pathname === '/token') {
      validToken = 'token-2';
      return Response.json({ access_token: validToken });
    }
    const authorization = new Headers(init?.headers).get('Authorization');
    if (authorization !== `Bearer ${validToken}`) {
      return Response.json({ error: { code: 401 } }, { status: 401 });
    }

    const path = url.pathname.replace('/drive/v3', '');
    if (overrides[path]) {
      return overrides[path]();
    }
    const drive = url.searchParams.get('driveId') ?? undefined;
    if (path === '/drives') {
      return Response.json({
        drives: sharedDrives.map((id) => {
          return { id };
        }),
      });
    }
    if (path === '/changes/startPageToken') {
      return Response.json({ startPageToken: 'changes-1' });
    }
    if (path === '/changes') {
      return Response.json({ changes, newStartPageToken: 'changes-2' });
    }
    if (path === '/files') {
      // Pages of two, to cover paging
      const from = Number(url.searchParams.get('pageToken') ?? 0);
      const listed = files.filter((file) => {
        return !file.trashed && file.drive === drive;
      });
      return Response.json({
        files: listed.slice(from, from + 2).map(describeFile),
        nextPageToken: listed.length > from + 2 ? String(from + 2) : undefined,
      });
    }

    const [, , id, action] = path.split('/');
    const file = files.find((candidate) => {
      return candidate.id === id;
    });
    if (!file) {
      return Response.json({ error: { code: 404 } }, { status: 404 });
    }
    if (action !== 'export' && url.searchParams.get('alt') !== 'media') {
      return Response.json(describeFile(file));
    }
    if (file.forbidden) {
      return Response.json(
        { error: { errors: [{ reason: file.forbidden }] } },
        { status: 403 },
      );
    }
    return new Response(
      typeof file.content === 'string'
        ? file.content
        : new Uint8Array(file.content),
    );
  }

  function drive(
    credentials: Record<string, unknown> = {},
    refresher?: CredentialRefresher,
  ): GoogleDriveIntegration {
    return new GoogleDriveIntegration(
      {
        accessToken: 'token-1',
        refreshToken: 'refresh-1',
        __integrationConfig: integrationConfig,
        __syncState: syncState,
        ...credentials,
      },
      undefined,
      refresher,
      'user-integration-1',
      undefined,
      async (ids) => {
        return new Map(
          [...saved].filter(([id]) => {
            return ids.includes(id);
          }),
        );
      },
      undefined,
      async (prefix) => {
        return new Set(
          [...saved.keys()].filter((id) => {
            return id.startsWith(prefix);
          }),
        );
      },
    );
  }

  /** Runs a whole sync and saves what it returns, like the poller. */
  async function sync(
    credentials: Record<string, unknown> = {},
  ): Promise<{ outputs: BaseTaskOutput[]; taskTypes: string[] }> {
    const outputs: BaseTaskOutput[] = [];
    const taskTypes: string[] = [];
    const queue = [new GoogleDriveTask('start')];
    while (queue.length > 0) {
      const task = queue.shift();
      taskTypes.push(task.type);
      const result: GoogleDriveTaskResult =
        await drive(credentials).runTask(task);
      result.output.forEach((output) => {
        outputs.push(output);
        if (output.deleted) {
          saved.delete(output.id);
          return;
        }
        saved.set(output.id, {
          externalId: output.id,
          externalTimestamp: output.timestamp,
          createdAt: new Date(),
          content: { ...output.content },
        });
      });
      syncState = { ...syncState, ...result.syncState };
      queue.push(...result.tasks);
    }
    return { outputs, taskTypes };
  }

  function outputOf(outputs: BaseTaskOutput[], id: string): BaseTaskOutput {
    return outputs.find((output) => {
      return output.id === id;
    });
  }

  it('indexes Google files and uploaded documents', async () => {
    files = [
      { id: 'doc', name: 'Plan', mimeType: DOC, content: 'The plan' },
      {
        id: 'sheet',
        name: 'Budget',
        mimeType: SHEET,
        content: readFileSync(join(FIXTURES, 'sample.xlsx')),
      },
      {
        id: 'pdf',
        name: 'lease.pdf',
        mimeType: 'application/pdf',
        content: readFileSync(join(FIXTURES, 'sample.pdf')),
      },
      { id: 'photo', name: 'photo.jpg', mimeType: 'image/jpeg' },
    ];

    const { outputs } = await sync();

    expect([...saved.keys()].sort()).toEqual([
      'google-drive:my-drive:doc',
      'google-drive:my-drive:pdf',
      'google-drive:my-drive:sheet',
    ]);
    expect(outputOf(outputs, 'google-drive:my-drive:doc')).toMatchObject({
      code: 200,
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
      searchableText: 'Plan The plan',
      content: {
        title: 'Plan',
        body: 'The plan',
        source: 'https://docs.google.com/doc',
        identities: [
          { value: 'ada@example.com', role: 'organizer' },
          { value: 'ada l', role: 'organizer' },
        ],
      },
    });
    expect(
      outputOf(outputs, 'google-drive:my-drive:sheet').content.body,
    ).toContain('Laptops');
    expect(
      outputOf(outputs, 'google-drive:my-drive:pdf').content.body,
    ).toContain('Lease agreement');
  });

  it('indexes shared drives, and removes one the user lost', async () => {
    sharedDrives = ['team'];
    files = [
      { id: 'doc', name: 'Team', mimeType: DOC, drive: 'team', content: 'x' },
    ];
    await sync();
    expect([...saved.keys()]).toEqual(['google-drive:team:doc']);

    sharedDrives = [];
    await sync();

    expect(saved.size).toBe(0);
    expect(syncState['drive:team']).toBeNull();
  });

  it('reads only changes on the next sync', async () => {
    files = [
      { id: 'a', name: 'A', mimeType: DOC, content: 'old' },
      { id: 'b', name: 'B', mimeType: DOC, content: 'b' },
      { id: 'c', name: 'C', mimeType: DOC, content: 'c' },
    ];
    await sync();
    files[0].content = 'new';
    files[0].modifiedTime = '2026-02-01T00:00:00.000Z';
    changes = [
      { fileId: 'a', file: describeFile(files[0]) },
      { fileId: 'b', removed: true },
      { fileId: 'c', file: { ...describeFile(files[2]), trashed: true } },
    ];

    const { outputs, taskTypes } = await sync();

    expect(taskTypes).toEqual(['start', 'listChanges', 'downloadFile']);
    expect(outputOf(outputs, 'google-drive:my-drive:a').content.body).toBe(
      'new',
    );
    expect([...saved.keys()]).toEqual(['google-drive:my-drive:a']);
    expect(syncState['drive:my-drive']).toMatchObject({
      changeToken: 'changes-2',
    });
  });

  it('lists every file again after a day, and removes missing ones', async () => {
    files = [
      { id: 'a', name: 'A', mimeType: DOC, content: 'a' },
      { id: 'b', name: 'B', mimeType: DOC, content: 'b' },
    ];
    await sync();
    // Its folder was trashed, which no change mentions
    files[1].trashed = true;
    syncState = {
      'drive:my-drive': {
        changeToken: 'changes-1',
        listedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      },
    };

    const { taskTypes } = await sync();

    expect(taskTypes).toEqual(['start', 'listFiles', 'removeMissingFiles']);
    expect([...saved.keys()]).toEqual(['google-drive:my-drive:a']);
  });

  it('removes nothing when Google returns an incomplete list', async () => {
    files = [{ id: 'a', name: 'A', mimeType: DOC, content: 'a' }];
    await sync();
    overrides['/files'] = () => {
      return Response.json({ files: [], incompleteSearch: true });
    };

    const result = await drive().runTask(
      new GoogleDriveTask('removeMissingFiles', { drive: 'my-drive' }),
    );

    expect(result.output).toEqual([]);
  });

  it('lists everything when the changes have expired', async () => {
    files = [{ id: 'a', name: 'A', mimeType: DOC, content: 'a' }];
    await sync();
    overrides['/changes'] = () => {
      return Response.json({ error: { code: 410 } }, { status: 410 });
    };

    const { taskTypes } = await sync();

    expect(taskTypes).toEqual([
      'start',
      'listChanges',
      'listFiles',
      'removeMissingFiles',
    ]);
  });

  it('saves a file it may not download by its name', async () => {
    files = [
      {
        id: 'locked',
        name: 'locked.pdf',
        mimeType: 'application/pdf',
        forbidden: 'cannotDownloadFile',
      },
      {
        id: 'long',
        name: 'Long',
        mimeType: DOC,
        forbidden: 'exportSizeLimitExceeded',
      },
      {
        id: 'huge',
        name: 'huge.pdf',
        mimeType: 'application/pdf',
        size: '99000000',
      },
    ];

    const { outputs } = await sync();

    expect(
      outputs.map((output) => {
        return [output.content.title, output.content.metadata.textFailure];
      }),
    ).toEqual([
      ['locked.pdf', 'unsupported'],
      ['Long', 'too-large'],
      ['huge.pdf', 'too-large'],
    ]);
  });

  it('asks the poller to retry when Google limits the rate', async () => {
    files = [
      { id: 'a', name: 'A', mimeType: DOC, forbidden: 'userRateLimitExceeded' },
    ];

    await expect(sync()).rejects.toMatchObject({
      status: 403,
      retryable: true,
    });
    expect(saved.size).toBe(0);
  });

  it('refreshes an expired token once and carries on', async () => {
    validToken = 'something-else';
    const getOAuthCredentials = jest.fn((_id, refresh) => {
      return refresh({ accessToken: 'token-1', refreshToken: 'refresh-1' });
    });

    const result = await drive({}, { getOAuthCredentials }).runTask(
      new GoogleDriveTask('start'),
    );

    expect(result.tasks).toHaveLength(1);
    expect(getOAuthCredentials).toHaveBeenCalledTimes(1);
    await expect(getOAuthCredentials.mock.results[0].value).resolves.toEqual({
      accessToken: 'token-2',
      refreshToken: 'refresh-1',
    });
  });

  it('builds the sign-in URL from the user’s own client', () => {
    const url = new URL(
      GoogleDriveIntegration.generateAuthorizationUrl(
        'https://canknowpy.example.com/callback',
        'state-1',
        integrationConfig,
      ),
    );

    expect(url.origin + url.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'client',
      redirect_uri: 'https://canknowpy.example.com/callback',
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      state: 'state-1',
      access_type: 'offline',
      prompt: 'consent',
    });
    expect(() => {
      GoogleDriveIntegration.generateAuthorizationUrl('https://x', 's', {});
    }).toThrow('Google Drive is not configured');
  });
});
