import * as path from 'path';
import * as dotenv from 'dotenv';

import {
  CrawlerAuthCredentials,
  CrawlerIntegration,
  CrawlerTask,
  parseMaxDepth,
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

  it('enqueues initial crawlPage task for start', async () => {
    const integration = makeIntegration(async () => new Set());

    const result = await integration.runTask(
      new CrawlerTask('start', { depth: 0 } as any),
    );

    expect(result.output).toHaveLength(0);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks?.[0].type).toBe('crawlPage');
    expect(result.tasks?.[0].payload.url).toBe('https://yewsearch.com');
  });

  it('uses canonical URL as output id with sorted query params', async () => {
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

  it('decodes HTML entities in the extracted title', async () => {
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

  it('does not enqueue subdomain links', async () => {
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

  it('treats a max depth of 0, nothing or text as 2', async () => {
    expect(
      ['0', 0, '', undefined, null, 'abc', '-1'].map(parseMaxDepth),
    ).toEqual([2, 2, 2, 2, 2, 2, 2]);
    expect(parseMaxDepth('3')).toBe(3);

    // The form sends text: "0" still follows links one level below the seed
    for (const maxDepth of ['0', '']) {
      mockFetch({
        status: 200,
        contentType: 'text/html',
        body: '<html><body><a href="/next">Next</a></body></html>',
        url: 'https://yewsearch.com/a',
      });
      const result = await new CrawlerIntegration(
        { seedUrl: 'https://yewsearch.com', maxDepth },
        async () => new Set(),
      ).runTask(
        new CrawlerTask('crawlPage', {
          url: 'https://yewsearch.com/a',
          depth: 1,
        } as any),
      );
      expect((result.tasks || []).map((t) => t.payload.url)).toEqual([
        'https://yewsearch.com/next',
      ]);
    }
  });

  const crawlLinks = async (links: string[]) => {
    mockFetch({
      status: 200,
      contentType: 'text/html',
      body: `<html><body>${links
        .map((href) => `<a href="${href}">x</a>`)
        .join('')}</body></html>`,
      url: 'https://yewsearch.com',
    });
    const result = await makeIntegration(async () => new Set()).runTask(
      new CrawlerTask('crawlPage', {
        url: 'https://yewsearch.com',
        depth: 0,
      } as any),
    );
    return result.tasks || [];
  };

  it('decodes HTML entities in extracted hrefs (dYqHazND)', async () => {
    const tasks = await crawlLinks([
      '/index.php?title=Foo&amp;section=2',
      '/page?a=1&#38;b=2',
    ]);
    const queued = tasks.map((t) => t.payload.url).sort();
    expect(queued).toEqual([
      'https://yewsearch.com/index.php?section=2&title=Foo',
      'https://yewsearch.com/page?a=1&b=2',
    ]);
    expect(queued.join(' ')).not.toContain('amp');
  });

  it('gives the same URL an identical follow-up payload regardless of referrer (ajoKcXCf)', async () => {
    const [fromA] = await crawlLinks(['/shared']);
    mockFetch({
      status: 200,
      contentType: 'text/html',
      body: '<a href="/shared">x</a>',
      url: 'https://yewsearch.com/other',
    });
    const fromB = (
      await makeIntegration(async () => new Set()).runTask(
        new CrawlerTask('crawlPage', {
          url: 'https://yewsearch.com/other',
          depth: 0,
        } as any),
      )
    ).tasks![0];
    expect(JSON.stringify(fromA.payload)).toEqual(
      JSON.stringify(fromB.payload),
    );
    expect(fromA.payload.discoveredFrom).toBeNull();
  });

  it('skips non-content MediaWiki URLs but keeps articles (nsO3KdNa)', async () => {
    const tasks = await crawlLinks([
      '/wiki/Special:Random',
      '/wiki/Special%3ARecentChangesLinked/Foo',
      '/index.php?title=Special:UserLogin&amp;returnto=Foo',
      '/index.php?title=Foo&amp;action=history',
      '/index.php?title=Foo&amp;oldid=61',
      '/index.php?title=Foo&amp;diff=826&amp;oldid=61',
      '/index.php?curid=11',
      '/api.php?action=help&amp;modules=query',
      '/wiki/Cynthia_Breazeal',
      '/index.php?title=Jesse_Gray',
    ]);
    expect(tasks.map((t) => t.payload.url).sort()).toEqual([
      'https://yewsearch.com/index.php?title=Jesse_Gray',
      'https://yewsearch.com/wiki/Cynthia_Breazeal',
    ]);
  });

  it('skips fetch when URL was already crawled', async () => {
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

  it('returns no work for direct cross-host task input', async () => {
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
