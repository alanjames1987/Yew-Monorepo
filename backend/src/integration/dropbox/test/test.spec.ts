import {
  DropboxIntegration,
  DropboxTask,
  DropboxTaskPayload,
} from '../src/main';
import { headerJson } from '../src/dropbox-api';

// Answers shaped like Dropbox's API v2 reference

const file = (
  name: string,
  path: string,
  fields: Record<string, unknown> = {},
) => {
  return {
    '.tag': 'file',
    name,
    path_display: path,
    size: 12,
    server_modified: '2026-12-01T10:00:00Z',
    is_downloadable: true,
    ...fields,
  };
};

describe('DropboxIntegration', () => {
  let requests: { url: string; body: unknown; arg: string | null }[];
  let failDownloadsWith: number | null;

  beforeEach(() => {
    requests = [];
    failDownloadsWith = null;
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init.headers);
      const body = init.body ? JSON.parse(String(init.body)) : null;
      requests.push({ url, body, arg: headers.get('Dropbox-API-Arg') });
      if (url.endsWith('/files/list_folder')) {
        if (body.path === '') {
          return Response.json({
            entries: [
              { '.tag': 'folder', name: 'Work', path_display: '/Work' },
              file('Notes.paper', '/Notes.paper', { is_downloadable: false }),
            ],
            cursor: 'c1',
            has_more: true,
          });
        }
        return Response.json({
          entries: [file('Plan für 2027.txt', '/Work/Plan für 2027.txt')],
          cursor: 'c3',
          has_more: false,
        });
      }
      if (url.endsWith('/files/list_folder/continue')) {
        return Response.json({
          entries: [file('readme.md', '/readme.md')],
          cursor: 'c2',
          has_more: false,
        });
      }
      if (url.endsWith('/files/download')) {
        if (failDownloadsWith) {
          return Response.json(
            { error_summary: 'too_many_requests/' },
            { status: failDownloadsWith, headers: { 'Retry-After': '30' } },
          );
        }
        const { path } = JSON.parse(headers.get('Dropbox-API-Arg'));
        return new Response(`text of ${path}`, {
          headers: {
            'Dropbox-API-Result': headerJson(file('x', path)),
          },
        });
      }
      return Response.json({ error_summary: 'not_found/' }, { status: 409 });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function sync(credentials: Record<string, unknown> = {}) {
    const saved: string[] = [];
    const queue = [new DropboxTask('start', new DropboxTaskPayload({}))];
    while (queue.length > 0) {
      const result = await new DropboxIntegration({
        accessToken: 'token',
        refreshToken: 'refresh',
        ...credentials,
      }).runTask(queue.shift());
      queue.push(...result.tasks);
      result.output.forEach((output) => {
        saved.push(`${output.content.source} ${output.content.body}`);
      });
    }
    return saved;
  }

  it('walks every folder and reads the files, but not Paper docs', async () => {
    await expect(sync()).resolves.toEqual([
      'https://www.dropbox.com/home?preview=readme.md text of /readme.md',
      'https://www.dropbox.com/home/Work?preview=Plan%20f%C3%BCr%202027.txt text of /Work/Plan für 2027.txt',
    ]);
    expect(requests[0].body).toEqual({
      path: '',
      recursive: false,
      limit: 2000,
    });
  });

  it('skips files over 25 MB and folders more than 20 levels down', async () => {
    expect(
      new DropboxIntegration({ accessToken: 'token', refreshToken: 'refresh' }),
    ).toMatchObject({ maxFileBytes: 26214400, maxDepth: 20 });

    // Every file here is 12 bytes
    await expect(sync({ maxFileBytes: 11 })).resolves.toEqual([]);
    await expect(sync({ maxDepth: 0 })).resolves.toEqual([
      'https://www.dropbox.com/home?preview=readme.md text of /readme.md',
    ]);
  });

  it('sends paths in the header as ASCII', async () => {
    await sync();

    const download = requests.find(({ arg }) => {
      return arg?.includes('Plan');
    });
    expect(download.arg).toBe('{"path":"/Work/Plan f\\u00fcr 2027.txt"}');
  });

  it('fails the sync when Dropbox asks it to wait', async () => {
    failDownloadsWith = 429;

    await expect(sync()).rejects.toMatchObject({
      retryable: true,
      response: { headers: { 'retry-after': '30' } },
    });
  });
});
