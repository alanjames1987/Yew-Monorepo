// Unit tests for crawler's delete-detection logic (handleCrawlPage treating
// a 404 on a previously-known URL as a direct delete signal). Mocks
// `global.fetch` the same way test.spec.ts already does, since
// CrawlerIntegration.request() calls headless-crawler's render endpoint via
// fetch() directly - no real HTTP server involved.

import {
  CrawlerAuthCredentials,
  CrawlerIntegration,
  CrawlerTask,
} from '../src/main';

describe('CrawlerIntegration delete detection', () => {
  // refreshMode defaults to 'new_only', which skips re-fetching a known URL
  // entirely (before any delete-detection code runs at all) - revisiting a
  // known URL at all requires 'stale_only'/'always', same as FTP's
  // refreshMode gates re-downloading a known file.
  const makeIntegration = (knownIds: Set<string>, refreshMode = 'always') =>
    new CrawlerIntegration(
      new CrawlerAuthCredentials({
        seedUrl: 'https://yewsearch.com',
        maxDepth: 2,
        refreshMode,
      } as any),
      async (ids: string[]) => new Set(ids.filter((id) => knownIds.has(id))),
    );

  // Same shape as test.spec.ts's mockFetch: headless-crawler's own response
  // is always 200/ok, with the target page's real status/url carried in
  // X-Response-Code/X-Response-URL headers instead.
  const mockFetch = (response: { status: number; url?: string }) => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: (key: string) => {
          const lower = key.toLowerCase();
          if (lower === 'x-response-code') {
            return String(response.status);
          }
          if (lower === 'x-response-url') {
            return response.url || null;
          }
          if (lower === 'content-type') {
            return 'text/html';
          }
          return null;
        },
      },
      text: jest.fn().mockResolvedValue('<html><body>gone</body></html>'),
    });
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('emits a delete output for a previously-known URL now returning 404', async () => {
    mockFetch({ status: 404, url: 'https://yewsearch.com/gone' });

    const integration = makeIntegration(
      new Set(['https://yewsearch.com/gone']),
    );
    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com/gone',
        depth: 0,
      } as any),
    );

    expect(result.output).toHaveLength(1);
    expect(result.output[0].deleted).toBe(true);
    expect(result.output[0].id).toBe('https://yewsearch.com/gone');
    expect(result.tasks).toEqual([]);
  });

  it('does not emit a delete for a previously-known URL still returning 200', async () => {
    mockFetch({ status: 200, url: 'https://yewsearch.com/kept' });

    const integration = makeIntegration(
      new Set(['https://yewsearch.com/kept']),
    );
    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com/kept',
        depth: 0,
      } as any),
    );

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });

  it('does not emit a delete for a URL discovered for the first time that 404s', async () => {
    mockFetch({ status: 404, url: 'https://yewsearch.com/never-existed' });

    const integration = makeIntegration(new Set());
    const result = await integration.runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com/never-existed',
        depth: 0,
      } as any),
    );

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });
});
