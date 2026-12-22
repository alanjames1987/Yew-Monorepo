import { ConfluenceIntegration, ConfluenceTask } from '../src/main';
import { ContentState } from '../../_base/main';

// A site that answers like Confluence Cloud's REST API v2 reference

interface FakePage {
  id: string;
  title: string;
  version: number;
  storage: string;
}

describe('ConfluenceIntegration', () => {
  let pages: FakePage[];
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  let pageListings: number;

  beforeEach(() => {
    pages = [
      {
        id: '1',
        title: 'Runbook',
        version: 3,
        storage:
          '<h1>Restart</h1><ac:structured-macro ac:name="code"><ac:parameter ac:name="language">bash</ac:parameter><ac:plain-text-body><![CDATA[systemctl restart app]]></ac:plain-text-body></ac:structured-macro>',
      },
      {
        id: '2',
        title: 'Holidays',
        version: 1,
        storage: '<p>Closed on Dec 25</p>',
      },
      { id: '3', title: 'Onboarding', version: 1, storage: '<p>Welcome</p>' },
    ];
    saved = new Map();
    syncState = {};
    pageListings = 0;
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      return answer(new URL(String(input)));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function answer(url: URL): Response {
    const path = url.pathname.replace('/wiki/api/v2', '');
    const query = url.searchParams;
    if (path === '/spaces') {
      const spaces = [{ id: '10', key: 'ENG', name: 'Engineering' }];
      return Response.json({
        results: spaces.filter(({ key }) => {
          return (
            !query.get('keys') || query.get('keys').split(',').includes(key)
          );
        }),
      });
    }
    if (path === '/spaces/10/pages') {
      pageListings++;
      // Two a page, with a cursor in a relative `next` link
      const start = Number(query.get('cursor') ?? 0);
      return Response.json({
        results: pages.slice(start, start + 2).map(({ id, title, version }) => {
          return { id, title, version: { number: version } };
        }),
        _links:
          start + 2 < pages.length
            ? {
                next: `/wiki/api/v2/spaces/10/pages?cursor=${start + 2}&limit=250`,
              }
            : {},
      });
    }
    if (path === '/pages') {
      const ids = query.get('id').split(',');
      return Response.json({
        results: pages
          .filter(({ id }) => {
            return ids.includes(id);
          })
          .map(({ id, title, version, storage }) => {
            return {
              id,
              title,
              spaceId: '10',
              authorId: 'acc-ada',
              createdAt: '2026-01-01T00:00:00.000Z',
              version: {
                number: version,
                createdAt: '2026-12-01T00:00:00.000Z',
                authorId: 'acc-bob',
              },
              body: { storage: { value: storage } },
              _links: { webui: `/spaces/ENG/pages/${id}/${title}` },
            };
          }),
      });
    }
    if (path === '/users-bulk') {
      return Response.json({
        results: [
          {
            accountId: 'acc-ada',
            displayName: 'Ada L',
            email: 'ada@example.com',
          },
          { accountId: 'acc-bob', displayName: 'Bob', email: '' },
        ],
      });
    }
    // No blog posts
    return Response.json({ results: [] });
  }

  /** Runs a whole sync and saves what it returns, like the poller. */
  async function sync(credentials: Record<string, unknown> = {}) {
    const outcomes: string[] = [];
    const queue = [new ConfluenceTask('start')];
    while (queue.length > 0) {
      const result = await new ConfluenceIntegration(
        {
          siteUrl: 'https://acme.atlassian.net/wiki/home',
          email: 'ada@example.com',
          apiToken: 'secret',
          ...credentials,
          __syncState: syncState,
        },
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
      ).runTask(queue.shift());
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

  it('indexes every page of every space', async () => {
    await expect(sync()).resolves.toEqual([
      'saved Runbook',
      'saved Holidays',
      'saved Onboarding',
    ]);
    expect(saved.get('confluence:10:pages:1')).toMatchObject({
      searchableText: 'Runbook Restart\n\nsystemctl restart app Engineering',
      content: {
        source: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/1/Runbook',
        identities: [
          { value: 'ada@example.com', role: 'sender' },
          { value: 'ada l', role: 'sender' },
          { value: 'bob', role: 'participant' },
        ],
      },
    });
  });

  it('reads only edited pages, and removes deleted ones', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    pages[1].version = 2;
    pages.pop();

    await expect(sync()).resolves.toEqual([
      'removed Onboarding',
      'saved Holidays',
    ]);
  });

  it('lists the pages once a sync, finding removed ones on the way', async () => {
    await sync();
    pages.shift();
    pageListings = 0;

    await expect(sync()).resolves.toEqual(['removed Runbook']);
    // The two pages left fit in one listing; before, removals listed again
    expect(pageListings).toBe(1);
  });

  it('removes the pages of a space taken off the list', async () => {
    await sync();

    await expect(sync({ spaces: 'eng' })).resolves.toEqual([]);
    await expect(sync({ spaces: 'HR' })).rejects.toThrow(
      "Confluence has no space HR, or you can't see it",
    );
    pages = [];
    await expect(sync()).resolves.toHaveLength(3);
    expect(saved.size).toBe(0);
  });
});
