// Unit tests for FTP's delete-detection logic (handleListDirectory diffing
// known externalIds against the current listing). basic-ftp's Client is
// replaced with jest.mock so list() returns canned directory entries - no
// real FTP server involved. Runs in the backend suite via
// delete-detection.spec.ts (the backend's jest only picks up *.spec.ts
// files) - same split used by google-calendar/test/test.ts +
// test.spec.ts.

const mockList = jest.fn();
const mockDownloadTo = jest.fn();

jest.mock('basic-ftp', () => ({
  ...jest.requireActual('basic-ftp'),
  Client: jest.fn().mockImplementation(() => ({
    access: jest.fn(),
    list: mockList,
    downloadTo: mockDownloadTo,
    close: jest.fn(),
  })),
}));

import {
  FtpIntegration,
  FtpAuthCredentials,
  FtpTask,
  FtpTaskPayload,
} from '../src/main';

const credentials = (overrides: Record<string, unknown> = {}) =>
  new FtpAuthCredentials({
    host: 'ftp.example.com',
    port: 21,
    username: 'user',
    password: 'pass',
    baseLocation: '/',
    recursive: 'true',
    ...overrides,
  });

const fileEntry = (name: string, overrides: Record<string, any> = {}) => ({
  name,
  type: 1, // basic-ftp FileType.File
  size: 10,
  modifiedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

const directoryEntry = (name: string) => ({ name, type: 2 }); // FileType.Directory

// Same shape PollingProcessor builds: a knownExternalIdsReader scoped to
// whatever the test says is already saved, mirroring
// UserIntegrationContentLookup.knownExternalIdsByPrefix's real LIKE-prefix
// behavior (anchored at the start, not a substring match).
const makeFtp = (
  knownIds: Set<string>,
  overrides: Record<string, unknown> = {},
) =>
  new FtpIntegration(
    credentials(overrides),
    undefined, // contentExists
    undefined, // credentialService
    'user-integration-1',
    undefined, // logger
    async () => new Map(), // contentStateReader
    undefined, // manifest
    async (prefix: string) =>
      new Set(Array.from(knownIds).filter((id) => id.startsWith(prefix))),
  );

const listTask = (path = '/') =>
  new FtpTask(
    'listDirectory',
    new FtpTaskPayload({ path, depth: 0, visited: [path] }),
  );

describe('FtpIntegration delete detection', () => {
  beforeEach(() => {
    mockList.mockReset();
    mockDownloadTo.mockReset();
  });

  it('downloads a file without listing its directory again', async () => {
    mockList.mockResolvedValue([fileEntry('notes.txt', { size: 5 })]);
    mockDownloadTo.mockImplementation(async (destination) => {
      await new Promise<void>((resolve, reject) => {
        destination.write(Buffer.from('hello'), (error) => {
          return error ? reject(error) : resolve();
        });
      });
    });

    const integration = makeFtp(new Set());
    const [download] = (await integration.runTask(listTask())).tasks;
    mockList.mockClear();
    const result = await integration.runTask(download);

    expect(mockList).not.toHaveBeenCalled();
    expect(result.output[0].content.body).toBe('hello');
    expect(result.output[0].content.metadata).toMatchObject({
      size: 5,
      modifiedDate: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(result.output[0].timestamp).toEqual(
      new Date('2026-01-01T00:00:00.000Z'),
    );
  });

  it('emits a delete output for a previously-known file no longer in the listing', async () => {
    mockList.mockResolvedValue([fileEntry('kept.txt')]);

    const integration = makeFtp(new Set(['/kept.txt', '/gone.txt']));
    const result = await integration.runTask(listTask());

    const deleteOutputs = result.output.filter((o) => o.deleted);
    expect(deleteOutputs.map((o) => o.id)).toEqual(['/gone.txt']);
    expect(deleteOutputs[0].content).toEqual({
      title: '',
      body: '',
      source: '',
      metadata: {},
      identities: [],
    });
  });

  it('does not emit a delete for a file that is still present', async () => {
    mockList.mockResolvedValue([fileEntry('kept.txt')]);

    const integration = makeFtp(new Set(['/kept.txt']));
    const result = await integration.runTask(listTask());

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });

  it('does not treat a file in a subdirectory as missing from the parent listing', async () => {
    mockList.mockResolvedValue([fileEntry('kept.txt'), directoryEntry('sub')]);

    const integration = makeFtp(new Set(['/kept.txt', '/sub/nested.txt']));
    const result = await integration.runTask(listTask());

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });

  it('deletes everything under a subdirectory that is gone', async () => {
    mockList.mockResolvedValue([fileEntry('kept.txt'), directoryEntry('sub')]);

    const integration = makeFtp(
      new Set([
        '/kept.txt',
        '/sub/nested.txt',
        '/gone/a.txt',
        '/gone/deep/b.txt',
      ]),
    );
    const result = await integration.runTask(listTask());

    const deletedIds = result.output.filter((o) => o.deleted).map((o) => o.id);
    expect(deletedIds).toEqual(['/gone/a.txt', '/gone/deep/b.txt']);
  });

  it('keeps files under a link, which may point to a directory', async () => {
    mockList.mockResolvedValue([{ name: 'link', type: 3 }]);

    const integration = makeFtp(new Set(['/link/a.txt']));
    const result = await integration.runTask(listTask());

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });

  it('does not delete anything when the base directory is empty', async () => {
    mockList.mockResolvedValue([]);

    const integration = makeFtp(
      new Set(['/a.pdf', '/b.txt', '/sub/nested.txt']),
    );
    const result = await integration.runTask(listTask());

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });

  it('applies the default file size limit when none is set', async () => {
    mockList.mockResolvedValue([
      fileEntry('small.pdf'),
      fileEntry('huge.pdf', { size: 26 * 1024 * 1024 }),
      fileEntry('photo.jpg'),
    ]);

    // The worker passes the stored credentials as they are, without defaults
    const integration = new FtpIntegration({ host: 'ftp.example.com' });
    const result = await integration.runTask(listTask());

    expect(result.tasks.map((task) => task.payload.filename)).toEqual([
      'small.pdf',
    ]);
  });

  it('removes a saved file the File Types setting no longer covers (uwXGQn5l)', async () => {
    mockList.mockResolvedValue([
      fileEntry('report.pdf'),
      fileEntry('notes.txt'),
    ]);

    const integration = makeFtp(new Set(['/report.pdf', '/notes.txt']), {
      fileTypes: '.pdf',
    });
    const result = await integration.runTask(listTask());

    const deletedIds = result.output.filter((o) => o.deleted).map((o) => o.id);
    expect(deletedIds).toEqual(['/notes.txt']);
  });

  it('removes files in subdirectories once subdirectories are not scanned (uwXGQn5l)', async () => {
    mockList.mockResolvedValue([fileEntry('kept.txt'), directoryEntry('sub')]);

    const integration = makeFtp(
      new Set(['/kept.txt', '/sub/nested.txt', '/sub/deep/b.txt']),
      { recursive: 'false' },
    );
    const result = await integration.runTask(listTask());

    const deletedIds = result.output.filter((o) => o.deleted).map((o) => o.id);
    expect(deletedIds).toEqual(['/sub/nested.txt', '/sub/deep/b.txt']);
    expect(result.tasks.filter((t) => t.type === 'listDirectory')).toEqual([]);
  });

  it('removes files outside a base directory that moved (uwXGQn5l)', async () => {
    mockList.mockResolvedValue([fileEntry('roadmap.md')]);

    const integration = makeFtp(
      new Set(['/Projects/roadmap.md', '/README.md', '/Reports/a.pdf']),
      { baseLocation: '/Projects' },
    );
    const result = await integration.runTask(listTask('/Projects'));

    const deletedIds = result.output.filter((o) => o.deleted).map((o) => o.id);
    expect(deletedIds.sort()).toEqual(['/README.md', '/Reports/a.pdf']);
  });

  it('keeps files outside the base directory while it lists nothing', async () => {
    mockList.mockResolvedValue([]);

    const integration = makeFtp(new Set(['/README.md']), {
      baseLocation: '/Projects',
    });
    const result = await integration.runTask(listTask('/Projects'));

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });

  it('emits no delete outputs when nothing was previously known', async () => {
    mockList.mockResolvedValue([fileEntry('new.txt')]);

    const integration = makeFtp(new Set());
    const result = await integration.runTask(listTask());

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });
});
