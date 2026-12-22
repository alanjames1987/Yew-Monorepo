import { NotionIntegration, NotionTask } from '../src/main';
import { ContentState } from '../../_base/main';

// A workspace that answers like Notion's API reference (version 2022-06-28)

const text = (value: string) => {
  return [{ plain_text: value }];
};
const block = (
  id: string,
  type: string,
  content: object,
  hasChildren = false,
) => {
  return { id, type, has_children: hasChildren, [type]: content };
};

describe('NotionIntegration', () => {
  let pages: Record<string, Record<string, unknown>>;
  let blocks: Record<string, unknown[]>;
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;
  let hiddenFromSearch: Set<string>;

  beforeEach(() => {
    pages = {
      'p-1': {
        id: 'p-1',
        object: 'page',
        url: 'https://www.notion.so/Runbook-p1',
        created_time: '2026-01-01T00:00:00.000Z',
        last_edited_time: '2026-12-01T00:00:00.000Z',
        parent: { type: 'workspace' },
        properties: { title: { type: 'title', title: text('Runbook') } },
      },
      'p-2': {
        id: 'p-2',
        object: 'page',
        url: 'https://www.notion.so/Bug-p2',
        created_time: '2026-01-01T00:00:00.000Z',
        last_edited_time: '2026-12-02T00:00:00.000Z',
        parent: { type: 'database_id' },
        properties: {
          Name: { type: 'title', title: text('Login bug') },
          Status: { type: 'status', status: { name: 'In progress' } },
          Tags: {
            type: 'multi_select',
            multi_select: [{ name: 'auth' }, { name: 'web' }],
          },
          Due: { type: 'date', date: { start: '2027-01-15', end: null } },
          Related: { type: 'relation', relation: [{ id: 'p-1' }] },
        },
      },
    };
    blocks = {
      'p-1': [
        block('b-1', 'heading_1', { rich_text: text('Restart') }),
        block('b-2', 'toggle', { rich_text: text('Steps') }, true),
        block('b-3', 'child_page', { title: 'Old runbook' }, true),
        block('b-4', 'table', {}, true),
      ],
      'b-2': [
        block('b-5', 'to_do', {
          rich_text: text('Drain traffic'),
          checked: true,
        }),
      ],
      'b-4': [
        block('b-6', 'table_row', { cells: [text('Host'), text('db-1')] }),
      ],
      'p-2': [
        block('b-7', 'paragraph', { rich_text: text('Fails on Safari') }),
      ],
    };
    saved = new Map();
    syncState = {};
    hiddenFromSearch = new Set();
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      const path = url.pathname.replace('/v1', '');
      if (path === '/search') {
        const body = JSON.parse(String(init.body));
        const all = Object.values(pages).filter(({ id }) => {
          return !hiddenFromSearch.has(String(id));
        });
        // One a page
        const start = Number(body.start_cursor ?? 0);
        return Response.json({
          results: all.slice(start, start + 1),
          has_more: start + 1 < all.length,
          next_cursor: String(start + 1),
        });
      }
      const page = /^\/pages\/(.+)$/.exec(path);
      if (page) {
        return page[1] in pages
          ? Response.json(pages[page[1]])
          : Response.json({ code: 'object_not_found' }, { status: 404 });
      }
      const children = /^\/blocks\/(.+)\/children$/.exec(path);
      return Response.json({
        results: blocks[children?.[1]] ?? [],
        has_more: false,
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function sync(credentials: Record<string, unknown> = {}) {
    const outcomes: string[] = [];
    const queue = [new NotionTask('start')];
    while (queue.length > 0) {
      const result = await new NotionIntegration(
        { apiToken: 'secret', __syncState: { ...syncState }, ...credentials },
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
      Object.assign(syncState, result.syncState ?? {});
      result.output.forEach((output) => {
        outcomes.push(`${output.deleted ? 'removed' : 'saved'} ${output.id}`);
        if (output.deleted) {
          saved.delete(output.id);
          return;
        }
        saved.set(output.id, {
          externalId: output.id,
          externalTimestamp: output.timestamp,
          createdAt: null,
          content: { ...output.content },
        });
      });
    }
    return outcomes;
  }

  it('indexes pages and database entries with their nested blocks', async () => {
    await expect(sync()).resolves.toEqual([
      'saved notion:p-1',
      'saved notion:p-2',
    ]);

    expect(saved.get('notion:p-1').content).toMatchObject({
      title: 'Runbook',
      body: 'Restart\nSteps\n  [x] Drain traffic\nOld runbook\n  Host | db-1',
      source: 'https://www.notion.so/Runbook-p1',
    });
    expect(saved.get('notion:p-2').content.body).toBe(
      'Status: In progress\nTags: auth, web\nDue: 2027-01-15\nFails on Safari',
    );
  });

  it('reads only edited pages, and removes ones no longer shared', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    pages['p-1'].last_edited_time = '2026-12-21T00:00:00.000Z';
    delete pages['p-2'];

    await expect(sync()).resolves.toEqual([
      'saved notion:p-1',
      'removed notion:p-2',
    ]);
  });

  it('keeps a page that search leaves out but still exists', async () => {
    await sync();
    hiddenFromSearch.add('p-2');

    await expect(sync()).resolves.toEqual(['saved notion:p-2']);
    expect(saved.has('notion:p-2')).toBe(true);
  });

  it('reads a page again when it was edited in the minute of the last sync', async () => {
    jest.useFakeTimers({
      now: new Date('2026-12-21T10:05:20.000Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    });
    try {
      pages['p-1'].last_edited_time = '2026-12-21T10:05:00.000Z';
      await sync();
      // Edited at 10:05:40, which Notion still shows as 10:05
      jest.setSystemTime(new Date('2026-12-21T10:10:00.000Z'));
      await expect(sync()).resolves.toEqual(['saved notion:p-1']);
      jest.setSystemTime(new Date('2026-12-21T10:15:00.000Z'));
      await expect(sync()).resolves.toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('removes a page deleted between listing and reading', async () => {
    const result = await new NotionIntegration({ apiToken: 'secret' }).runTask(
      new NotionTask('readPages', { ids: ['gone'] }),
    );

    expect(result.output).toMatchObject([{ id: 'notion:gone', deleted: true }]);
  });
});
