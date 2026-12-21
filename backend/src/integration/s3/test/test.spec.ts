import { S3Integration, S3Task, S3TaskPayload } from '../src/main';
import { FileServerUnavailableError } from '../../_base/file-server';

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
