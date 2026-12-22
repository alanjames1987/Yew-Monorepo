import { S3Integration, S3Task, S3TaskPayload } from '../src/main';
import { FileServerUnavailableError } from '../../_base/file-server';
import { ContentState } from '../../_base/main';

// Answers in the shape of S3's ListObjectsV2. The integration was also run
// against a real S3-compatible server (SeaweedFS).

const listing = (prefix: string, page: number) => {
  const truncated = prefix === '' && page === 1;
  return `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>docs</Name><Prefix>${prefix}</Prefix>
  <IsTruncated>${truncated}</IsTruncated>
  ${truncated ? '<NextContinuationToken>1/2==</NextContinuationToken>' : ''}
  ${
    prefix === ''
      ? page === 1
        ? '<Contents><Key>readme.txt</Key><LastModified>2026-12-01T10:00:00.000Z</LastModified><Size>14</Size></Contents>'
        : '<CommonPrefixes><Prefix>reports/</Prefix></CommonPrefixes>'
      : '<Contents><Key>reports/</Key><Size>0</Size><LastModified>2026-12-01T10:00:00.000Z</LastModified></Contents><Contents><Key>reports/Q4 &amp; more.txt</Key><LastModified>2026-12-02T10:00:00.000Z</LastModified><Size>12</Size></Contents>'
  }
</ListBucketResult>`;
};

describe('S3Integration', () => {
  let requests: URL[];

  beforeEach(() => {
    requests = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      if (request.method === 'HEAD') {
        return new Response(null, {
          status: 403,
          headers: { 'x-amz-bucket-region': 'eu-west-2' },
        });
      }
      if (
        !request.headers.get('authorization')?.startsWith('AWS4-HMAC-SHA256')
      ) {
        return new Response('unsigned', { status: 400 });
      }
      if (url.searchParams.get('list-type') === '2') {
        const page = url.searchParams.get('continuation-token') ? 2 : 1;
        return new Response(listing(url.searchParams.get('prefix'), page));
      }
      return new Response(`text of ${decodeURIComponent(url.pathname)}`);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function s3(credentials: Record<string, unknown> = {}) {
    return new S3Integration({
      bucket: 'docs',
      accessKeyId: 'AKIA1',
      secretAccessKey: 'secret',
      ...credentials,
    });
  }

  async function sync(credentials: Record<string, unknown> = {}) {
    const saved: string[] = [];
    const queue = [new S3Task('start', new S3TaskPayload({}))];
    while (queue.length > 0) {
      const result = await s3(credentials).runTask(queue.shift());
      queue.push(...result.tasks);
      result.output.forEach((output) => {
        saved.push(`${output.id}: ${output.content.body}`);
      });
    }
    return saved;
  }

  it('finds the region on AWS, and reads every page of every folder', async () => {
    await expect(sync()).resolves.toEqual([
      '/readme.txt: text of /readme.txt',
      '/reports/Q4 & more.txt: text of /reports/Q4 & more.txt',
    ]);
    expect(requests[0].href).toBe('https://s3.amazonaws.com/docs');
    expect(requests[1].origin).toBe('https://docs.s3.eu-west-2.amazonaws.com');
  });

  it('uses the address of another service, with the bucket in the path', async () => {
    await sync({ endpoint: 'storage.example.com/', region: 'auto' });

    expect(
      requests.every((url) => {
        return url.origin === 'https://storage.example.com';
      }),
    ).toBe(true);
    expect(requests.at(-1).pathname).toBe('/docs/reports/Q4%20%26%20more.txt');
  });

  it('skips files over the size limit and folders past the depth limit', async () => {
    // 25 MB and 20 levels when they aren't set
    expect(s3()).toMatchObject({ maxFileBytes: 26214400, maxDepth: 20 });
    expect(s3({ maxDepth: 'abc', maxFileBytes: '' })).toMatchObject({
      maxFileBytes: 26214400,
      maxDepth: 20,
    });

    // Listed as 14 and 12 bytes
    const saved = await sync({ maxFileBytes: 13 });
    expect(
      saved.map((line) => {
        return line.split(':')[0];
      }),
    ).toEqual(['/reports/Q4 & more.txt']);
    await expect(sync({ maxDepth: 0 })).resolves.toEqual([
      '/readme.txt: text of /readme.txt',
    ]);
  });

  it('refreshes a stale file by when it was downloaded, not when it was changed', async () => {
    const hour = 60 * 60 * 1000;
    // Listed as changed on 2026-12-01, long before the refresh interval
    const downloads = async (savedState: Partial<ContentState>) => {
      const integration = new S3Integration(
        {
          bucket: 'docs',
          accessKeyId: 'AKIA1',
          secretAccessKey: 'secret',
          recursive: false,
          refreshMode: 'stale_only',
          refreshIntervalMinutes: 60,
        },
        undefined,
        undefined,
        'user-integration-1',
        undefined,
        async (ids) => {
          return new Map(
            ids.map((id) => {
              return [
                id,
                {
                  externalId: id,
                  externalTimestamp: new Date('2026-12-01T10:00:00.000Z'),
                  createdAt: null,
                  ...savedState,
                  content: {
                    metadata: {
                      size: 14,
                      modifiedDate: '2026-12-01T10:00:00.000Z',
                      ...(savedState.content?.metadata as object),
                    },
                  },
                },
              ];
            }),
          );
        },
        undefined,
        async () => {
          return new Set();
        },
      );
      const result = await integration.runTask(
        new S3Task('start', new S3TaskPayload({})),
      );
      return result.tasks
        .filter((task) => {
          return task.type === 'downloadFile';
        })
        .map((task) => {
          return task.payload.filename;
        });
    };
    const ago = (ms: number) => {
      return new Date(Date.now() - ms).toISOString();
    };

    await expect(
      downloads({ content: { metadata: { downloadedAt: ago(hour / 2) } } }),
    ).resolves.toEqual([]);
    await expect(
      downloads({ content: { metadata: { downloadedAt: ago(2 * hour) } } }),
    ).resolves.toEqual(['readme.txt']);
    // Saved before the download time was kept: when it was first saved
    await expect(
      downloads({ createdAt: new Date(ago(hour / 2)) }),
    ).resolves.toEqual([]);
    await expect(
      downloads({ createdAt: new Date(ago(2 * hour)) }),
    ).resolves.toEqual(['readme.txt']);
  });

  it('keeps when a file was downloaded, and moves it on only for stale_only', async () => {
    const downloadedAt = async (refreshMode: string, savedAt?: string) => {
      const integration = new S3Integration(
        {
          bucket: 'docs',
          accessKeyId: 'AKIA1',
          secretAccessKey: 'secret',
          refreshMode,
        },
        undefined,
        undefined,
        'user-integration-1',
        undefined,
        async (ids) => {
          return new Map(
            ids.map((id) => {
              return [
                id,
                {
                  externalId: id,
                  externalTimestamp: null,
                  createdAt: null,
                  content: { metadata: { downloadedAt: savedAt } },
                },
              ];
            }),
          );
        },
      );
      const result = await integration.runTask(
        new S3Task(
          'downloadFile',
          new S3TaskPayload({ path: '/', filename: 'readme.txt' }),
        ),
      );
      return result.output[0].content.metadata.downloadedAt as string;
    };
    const old = '2026-01-01T00:00:00.000Z';

    await expect(downloadedAt('always', old)).resolves.toBe(old);
    expect(Date.parse(await downloadedAt('stale_only', old))).toBeGreaterThan(
      Date.parse(old),
    );
    expect(Date.parse(await downloadedAt('always'))).toBeGreaterThan(
      Date.parse(old),
    );
  });

  it('fails the sync when the login is refused', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async () => {
      return new Response(
        '<Error><Code>InvalidAccessKeyId</Code><Message>No such key</Message></Error>',
        { status: 403 },
      );
    });
    const integration = s3({ region: 'us-east-1' });

    await expect(integration.validateAuthentication()).resolves.toBe(false);
    await expect(
      integration.runTask(new S3Task('start', new S3TaskPayload({}))),
    ).rejects.toBeInstanceOf(FileServerUnavailableError);
  });
});
