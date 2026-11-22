// N7LUdqgv: a target page returning a configured status (default 429/503)
// rotates the yew-proxy Tor identity and fails the task as retryable,
// instead of saving the error page as content. headless-crawler's own
// errors (e.g. its 429 when its queue is full) keep their status so the
// poller retries them too. Config is mocked so each case can set the
// rotate URL; fetch() is mocked the same way test.spec.ts does.
const mockSecrets = {
  HEADLESS_CRAWLER_URL: 'http://headless-crawler:3000',
  HEADLESS_CRAWLER_TOKEN: '',
  HEADLESS_CRAWLER_PROXY_SERVER: 'socks5://yew-proxy:9050',
  HEADLESS_CRAWLER_PROXY_ROTATE_URL: 'http://yew-proxy:8080/rotate-identity',
  HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN: 'test-token',
  HEADLESS_CRAWLER_ROTATE_ON_STATUS: [429, 503],
};
jest.mock('../../../common/config/secrets', () => mockSecrets);

import {
  CrawlerAuthCredentials,
  CrawlerIntegration,
  CrawlerTask,
} from '../src/main';

const ROTATE_URL = 'http://yew-proxy:8080/rotate-identity';

// headless-crawler answers 200 with the target's status in X-Response-Code.
const renderResponse = (status: number) => ({
  ok: true,
  status: 200,
  headers: {
    get: (key: string) => {
      const lower = key.toLowerCase();
      if (lower === 'content-type') return 'text/html';
      if (lower === 'x-response-code') return String(status);
      if (lower === 'x-response-url') return 'https://yewsearch.com';
      return null;
    },
  },
  text: jest.fn().mockResolvedValue('<html><title>t</title></html>'),
});

const makeIntegration = () =>
  new CrawlerIntegration(
    new CrawlerAuthCredentials({
      seedUrl: 'https://yewsearch.com',
      maxDepth: 2,
    } as any),
    async () => new Set(),
  );

const crawl = (integration: CrawlerIntegration) =>
  integration.runTask(
    new CrawlerTask('crawlPage', {
      url: 'https://yewsearch.com',
      depth: 0,
    } as any),
  );

describe('Crawler proxy rotation on throttling statuses (N7LUdqgv)', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    mockSecrets.HEADLESS_CRAWLER_PROXY_ROTATE_URL = ROTATE_URL;
    mockSecrets.HEADLESS_CRAWLER_ROTATE_ON_STATUS = [429, 503];
    fetchMock = jest.fn();
    (global as any).fetch = fetchMock;
  });

  it('rotates the identity and throws a retryable error on a 429 page', async () => {
    fetchMock
      .mockResolvedValueOnce(renderResponse(429))
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' });

    const error: any = await crawl(makeIntegration()).catch((e) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(429);
    expect(error.retryable).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(ROTATE_URL);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-token');
  });

  it('still throws retryable when the rotation call fails', async () => {
    fetchMock
      .mockResolvedValueOnce(renderResponse(503))
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED'));

    const error: any = await crawl(makeIntegration()).catch((e) => e);

    expect(error.status).toBe(503);
    expect(error.retryable).toBe(true);
  });

  it('retries without rotating when no rotate URL is configured', async () => {
    mockSecrets.HEADLESS_CRAWLER_PROXY_ROTATE_URL = '';
    fetchMock.mockResolvedValueOnce(renderResponse(429));

    const error: any = await crawl(makeIntegration()).catch((e) => e);

    expect(error.retryable).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('uses the configured status list', async () => {
    mockSecrets.HEADLESS_CRAWLER_ROTATE_ON_STATUS = [403];
    fetchMock
      .mockResolvedValueOnce(renderResponse(403))
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' });

    const error: any = await crawl(makeIntegration()).catch((e) => e);
    expect(error.status).toBe(403);
    expect(fetchMock.mock.calls[1][0]).toBe(ROTATE_URL);
  });

  it('saves a 429 page as normal output when 429 is not in the list', async () => {
    mockSecrets.HEADLESS_CRAWLER_ROTATE_ON_STATUS = [503];
    fetchMock.mockResolvedValueOnce(renderResponse(429));

    const result = await crawl(makeIntegration());

    expect(result.output).toHaveLength(1);
    expect(result.output[0].code).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps headless-crawler’s own status on its error, without rotating', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 429,
      text: async () => 'Too many requests',
    });

    const error: any = await crawl(makeIntegration()).catch((e) => e);

    expect(error.status).toBe(429);
    expect(error.message).toContain('headless-crawler request failed (429)');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
