import { RssIntegration, RssTask, RssTaskResult } from '../src/main';
import { ContentState } from '../../_base/main';

const RSS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel><title>Ada &amp; Bob</title><link>https://blog.example.com</link>
    <item>
      <title>Rate limiting &amp; you</title>
      <link>/rate-limiting</link>
      <guid isPermaLink="false">post-1</guid>
      <pubDate>Mon, 21 Dec 2026 14:00:00 GMT</pubDate>
      <dc:creator>Ada L</dc:creator><category>Security</category>
      <description>Short version</description>
      <content:encoded><![CDATA[<p>The <a href="https://x.example">whole</a> post</p>]]></content:encoded>
    </item>
    <item>
      <description>&lt;p&gt;A post without a title&lt;/p&gt;</description>
      <link>javascript:alert(1)</link>
    </item>
  </channel>
</rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Releases</title>
  <entry><id>tag:1</id><title>v1.2</title><updated>2026-12-21T19:40:58Z</updated>
    <link rel="alternate" href="https://example.com/v1.2"/>
    <author><name>Bob</name></author>
    <content type="html">&lt;h2&gt;Bug fixes&lt;/h2&gt;</content></entry>
</feed>`;

const JSON_FEED = JSON.stringify({
  version: 'https://jsonfeed.org/version/1.1',
  title: 'Notes',
  items: [
    {
      id: '1',
      url: 'https://example.com/1',
      title: 'A note',
      content_text: 'Plain text',
      date_published: '2020-08-07T11:44:36-05:00',
    },
  ],
});

describe('RssIntegration', () => {
  let feeds: Record<string, string>;
  let requests: { url: string; headers: Headers }[];
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    feeds = { 'https://blog.example.com/feed': RSS };
    requests = [];
    saved = new Map();
    syncState = {};
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init.headers);
      requests.push({ url, headers });
      if (!(url in feeds)) {
        return new Response('gone', { status: 404 });
      }
      const etag = `"${feeds[url].length}"`;
      if (headers.get('If-None-Match') === etag) {
        return new Response(null, { status: 304 });
      }
      return new Response(feeds[url], { headers: { etag } });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function rss(credentials: Record<string, unknown>): RssIntegration {
    return new RssIntegration(
      { ...credentials, __syncState: syncState },
      undefined,
      undefined,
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
    feedUrls = Object.keys(feeds).join(', '),
    credentials: Record<string, unknown> = {},
  ): Promise<string[]> {
    const outcomes: string[] = [];
    const queue = [new RssTask('start')];
    while (queue.length > 0) {
      const result: RssTaskResult = await rss({
        feedUrls,
        ...credentials,
      }).runTask(queue.shift());
      queue.push(...result.tasks);
      syncState = { ...syncState, ...result.syncState };
      result.output.forEach((output) => {
        if (output.deleted) {
          outcomes.push(`removed ${saved.get(output.id).content.title}`);
          saved.delete(output.id);
          return;
        }
        outcomes.push(`saved ${output.content.title}`);
        saved.set(output.id, {
          externalId: output.id,
          externalTimestamp: output.timestamp,
          createdAt: null,
          content: { ...output.content },
          searchableText: output.searchableText,
        });
      });
    }
    return outcomes;
  }

  it('indexes the whole text of each article', async () => {
    await expect(sync()).resolves.toEqual([
      'saved Rate limiting & you',
      'saved A post without a title',
    ]);

    const [post, untitled] = [...saved.values()];
    expect(post).toMatchObject({
      externalTimestamp: new Date('2026-12-21T14:00:00Z'),
      searchableText:
        'Rate limiting & you The whole post Ada & Bob Ada L Security',
      content: {
        body: 'The whole post',
        source: 'https://blog.example.com/rate-limiting',
        identities: [{ value: 'ada l', role: 'sender' }],
      },
    });
    // Never a link that could run a script
    expect(untitled.content.source).toBe('https://blog.example.com/feed');
  });

  it('reads Atom and JSON feeds', async () => {
    feeds = {
      'https://example.com/releases.atom': ATOM,
      'https://example.com/feed.json': JSON_FEED,
    };

    await expect(sync()).resolves.toEqual(['saved v1.2', 'saved A note']);
    expect(
      [...saved.values()].map(({ content }) => {
        return [content.body, content.source];
      }),
    ).toEqual([
      ['Bug fixes', 'https://example.com/v1.2'],
      ['Plain text', 'https://example.com/1'],
    ]);
  });

  it('saves only edited articles, and keeps ones that left the feed', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);
    expect(requests[1].headers.get('If-None-Match')).toBeTruthy();

    feeds['https://blog.example.com/feed'] = RSS.replace(
      'whole</a> post',
      'corrected</a> post',
    ).replace(/<item>\s*<description>[^]*<\/item>/, '');

    await expect(sync()).resolves.toEqual(['saved Rate limiting & you']);
    expect(saved.size).toBe(2);
    await expect(sync(undefined, { __forceRefetch: true })).resolves.toEqual([
      'saved Rate limiting & you',
    ]);
  });

  it('removes the articles of a feed taken off the list', async () => {
    feeds['https://example.com/releases.atom'] = ATOM;
    await sync();

    await expect(sync('https://blog.example.com/feed')).resolves.toEqual([
      'removed v1.2',
    ]);
  });

  it('sends the login in an address as a header, and never saves it', async () => {
    await sync('https://ada:p%40ss@blog.example.com/feed');

    expect(requests[0].url).toBe('https://blog.example.com/feed');
    expect(requests[0].headers.get('Authorization')).toBe(
      `Basic ${Buffer.from('ada:p@ss').toString('base64')}`,
    );
    expect(JSON.stringify([...saved])).not.toContain('p%40ss');
  });

  it('keeps a feed when its password changes', async () => {
    await sync('https://ada:old@blog.example.com/feed');

    // Same feed, still unchanged: nothing removed or saved again
    await expect(
      sync('https://ada:new@blog.example.com/feed'),
    ).resolves.toEqual([]);
  });

  it('splits addresses on commas, spaces and new lines', async () => {
    feeds = {
      'https://a.example/feed': RSS,
      'https://b.example/rss?ids=1,2': ATOM,
      'https://c.example/feed.json': JSON_FEED,
    };

    await sync('a.example/feed,b.example/rss?ids=1,2\nc.example/feed.json');

    expect(
      requests.map(({ url }) => {
        return url;
      }),
    ).toEqual(Object.keys(feeds));
  });

  it('refuses a page that is not a feed', async () => {
    feeds = { 'https://example.com/': '<html><body>Hello</body></html>' };

    await expect(
      rss({ feedUrls: 'https://example.com/' }).validateAuthentication(),
    ).resolves.toBe(false);
    await expect(sync()).rejects.toThrow("https://example.com/ isn't a feed");
  });
});
