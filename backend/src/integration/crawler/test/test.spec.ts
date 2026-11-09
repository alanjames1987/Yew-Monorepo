import * as path from 'path';
import * as dotenv from 'dotenv';

import {
  CrawlerAuthCredentials,
  CrawlerIntegration,
  CrawlerTask,
} from '../src/main';

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  override: true,
});

describe('Crawler Integration', () => {
  const makeIntegration = (
    contentExists?: (ids: string[]) => Promise<Set<string>>,
  ) => {
    return new CrawlerIntegration(
      new CrawlerAuthCredentials({
        seedUrl: 'https://yewsearch.com',
        maxDepth: 2,
      } as any),
      contentExists,
    );
  };

  // headless-crawler's own HTTP response is always 200/ok regardless of
  // what the target page returned - the target's real status/final URL
  // come back as X-Response-Code/X-Response-URL headers instead (confirmed
  // against a real browserless/chrome instance). This mocks that actual
  // shape, not a plain fetch() Response, since CrawlerIntegration.request()
  // now calls headless-crawler rather than fetching `url` directly.
  const mockFetch = (response: {
    status: number;
    contentType: string;
    body: string;
    url?: string;
  }) => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: (key: string) => {
          const lower = key.toLowerCase();
          if (lower === 'content-type') {
            return response.contentType;
          }
          if (lower === 'x-response-code') {
            return String(response.status);
          }
          if (lower === 'x-response-url') {
            return response.url || 'https://yewsearch.com/page?b=2&a=1';
          }
          return null;
        },
      },
      text: jest.fn().mockResolvedValue(response.body),
    });
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should enqueue initial crawlPage task for start', async () => {
    const integration = makeIntegration(async () => new Set());

    const result = await integration.runTask(
      new CrawlerTask('start', { depth: 0 } as any),
    );

    expect(result.output).toHaveLength(0);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks?.[0].type).toBe('crawlPage');
    expect(result.tasks?.[0].payload.url).toBe('https://yewsearch.com');
  });

  it('should use canonical URL as output id with sorted query params', async () => {
    mockFetch({
      status: 200,
      contentType: 'text/html',
      body: '<html><head><title>T</title></head><body></body></html>',
      url: 'https://yewsearch.com/page?z=9&a=1&b=2',
    });

    const integration = makeIntegration(async () => new Set());

    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com/page?b=2&z=9&a=1',
        depth: 0,
      } as any),
    );

    expect(result.output).toHaveLength(1);
    expect(result.output[0].id).toBe('https://yewsearch.com/page?a=1&b=2&z=9');
  });

  it('should decode HTML entities in the extracted title', async () => {
    mockFetch({
      status: 200,
      contentType: 'text/html',
      body: '<html><head><title>Bob&#39;s Burgers &amp; Fries</title></head><body></body></html>',
      url: 'https://yewsearch.com/page',
    });

    const integration = makeIntegration(async () => new Set());

    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com/page',
        depth: 0,
      } as any),
    );

    expect(result.output[0].content.title).toBe("Bob's Burgers & Fries");
  });

  it('should not enqueue subdomain links', async () => {
    mockFetch({
      status: 200,
      contentType: 'text/html',
      body: `
        <html>
          <body>
            <a href="https://yewsearch.com/a">A</a>
            <a href="https://app.yewsearch.com/b">B</a>
            <a href="/c">C</a>
          </body>
        </html>
      `,
      url: 'https://yewsearch.com',
    });

    const integration = makeIntegration(async (ids: string[]) => {
      return new Set(ids.filter((id) => id.endsWith('/a')));
    });

    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com',
        depth: 0,
      } as any),
    );

    const queued = (result.tasks || []).map((t) => t.payload.url).sort();
    expect(queued).toEqual(['https://yewsearch.com/c']);
  });

  it('should skip fetch when URL was already crawled', async () => {
    (global as any).fetch = jest.fn();
    const integration = makeIntegration(async () => {
      return new Set(['https://yewsearch.com/a']);
    });

    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com/a',
        depth: 0,
      } as any),
    );

    expect((global as any).fetch).not.toHaveBeenCalled();
    expect(result.output).toHaveLength(0);
    expect(result.tasks).toHaveLength(0);
  });

  it('should return no work for direct cross-host task input', async () => {
    (global as any).fetch = jest.fn();
    const integration = makeIntegration(async () => new Set());

    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://www.yewsearch.com/a',
        depth: 0,
      } as any),
    );

    expect((global as any).fetch).not.toHaveBeenCalled();
    expect(result.output).toHaveLength(0);
    expect(result.tasks).toHaveLength(0);
  });
});
