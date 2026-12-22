import {
  PaperlessIntegration,
  PaperlessTask,
  PaperlessTaskResult,
} from '../src/main';
import { ContentState } from '../../_base/main';

// Answers copied from a real Paperless-ngx 3.6 server

interface FakeDocument {
  id: number;
  title: string;
  content: string;
  modified: string;
  tags?: number[];
  correspondent?: number;
  notes?: { note: string }[];
}

describe('PaperlessIntegration', () => {
  let documents: FakeDocument[];
  // Ids left out of the full list, as when documents shift between pages
  let hiddenFromList: number[];
  let forbiddenPaths: string[];
  let nameRequests: string[];
  let saved: Map<string, ContentState>;

  beforeEach(() => {
    documents = [
      {
        id: 1,
        title: 'Scanned lease',
        content: 'SCANNED INVOICE 42',
        modified: '2026-12-21T20:33:54.260287Z',
        tags: [1],
        correspondent: 1,
        notes: [{ note: 'Call Ada' }],
      },
      {
        id: 2,
        title: 'sample',
        content: 'Lease agreement',
        modified: '2026-12-21T20:33:56.181066Z',
      },
    ];
    hiddenFromList = [];
    forbiddenPaths = [];
    nameRequests = [];
    saved = new Map();
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      return answer(new URL(String(input)), init);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function answer(url: URL, init: RequestInit): Response {
    if (new Headers(init.headers).get('Authorization') !== 'Token secret') {
      return Response.json({ detail: 'Invalid token.' }, { status: 401 });
    }
    if (forbiddenPaths.includes(url.pathname)) {
      return Response.json({ detail: 'No permission.' }, { status: 403 });
    }
    return Response.json(page(url));
  }

  function page(url: URL): { results: unknown[]; next: string | null } {
    if (url.pathname !== '/paperless/api/documents/') {
      const kind = url.pathname.split('/')[3];
      nameRequests.push(`${kind} ${url.searchParams.get('id__in')}`);
      const name = kind === 'tags' ? 'lease' : 'Contoso Ltd';
      return {
        results: [
          { id: 1, name },
          { id: 2, name: 'unused' },
        ].filter(({ id }) => {
          return url.searchParams.get('id__in').split(',').includes(String(id));
        }),
        next: null,
      };
    }
    const ids = url.searchParams.get('id__in')?.split(',').map(Number);
    if (ids) {
      const results = documents
        .filter((document) => {
          return ids.includes(document.id);
        })
        .map((document) => {
          return {
            created: '2026-12-20',
            original_file_name: 'scan.pdf',
            correspondent: null,
            document_type: null,
            tags: [],
            notes: [],
            ...document,
          };
        });
      return { results, next: null };
    }
    // Pages of one, to cover paging
    const listed = documents.filter((document) => {
      return !hiddenFromList.includes(document.id);
    });
    const number = Number(url.searchParams.get('page'));
    return {
      results: listed.slice(number - 1, number).map(({ id, modified }) => {
        return { id, modified };
      }),
      next: listed.length > number ? 'http://internal:8000/?page=2' : null,
    };
  }

  function paperless(
    credentials: Record<string, unknown> = {},
  ): PaperlessIntegration {
    return new PaperlessIntegration(
      {
        serverUrl: 'https://nas.example.com/paperless/',
        apiToken: ' secret ',
        ...credentials,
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
    );
  }

  /** Runs a whole sync and saves what it returns, like the poller. */
  async function sync(
    credentials: Record<string, unknown> = {},
  ): Promise<string[]> {
    const outcomes: string[] = [];
    const queue = [new PaperlessTask('start')];
    while (queue.length > 0) {
      const result: PaperlessTaskResult = await paperless(credentials).runTask(
        queue.shift(),
      );
      queue.push(...result.tasks);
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
          searchableText: output.searchableText,
        });
      });
    }
    return outcomes;
  }

  it('indexes the text, notes and labels of every document', async () => {
    await expect(sync()).resolves.toEqual([
      'saved paperless-ngx:1',
      'saved paperless-ngx:2',
    ]);

    expect(saved.get('paperless-ngx:1')).toMatchObject({
      externalTimestamp: new Date('2026-12-20T00:00:00.000Z'),
      searchableText:
        'Scanned lease SCANNED INVOICE 42\n\nCall Ada Contoso Ltd lease scan.pdf',
      content: {
        title: 'Scanned lease',
        body: 'SCANNED INVOICE 42\n\nCall Ada',
        source: 'https://nas.example.com/paperless/documents/1/details',
        metadata: { correspondent: 'Contoso Ltd', tags: ['lease'] },
        identities: [{ value: 'contoso ltd', role: 'participant' }],
      },
    });
  });

  it('reads only new and changed documents, and removes deleted ones', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    documents[0].modified = '2026-12-22T00:00:00.000000Z';
    documents.pop();

    await expect(sync()).resolves.toEqual([
      'removed paperless-ngx:2',
      'saved paperless-ngx:1',
    ]);
    await expect(sync({ __forceRefetch: true })).resolves.toEqual([
      'saved paperless-ngx:1',
    ]);
  });

  it('keeps a document that was only missing from the list', async () => {
    await sync();
    hiddenFromList = [2];

    await expect(sync()).resolves.toEqual([]);
  });

  it('reads only the names the documents use', async () => {
    await sync();

    expect(nameRequests.sort()).toEqual(['correspondents 1', 'tags 1']);
  });

  it('works when the user may not see tags', async () => {
    forbiddenPaths = ['/paperless/api/tags/'];

    await sync();

    expect(saved.get('paperless-ngx:1').content.metadata).toMatchObject({
      tags: [],
      correspondent: 'Contoso Ltd',
    });
  });

  it('reports a wrong token as a 401', async () => {
    const integration = paperless({ apiToken: 'wrong' });

    await expect(integration.validateAuthentication()).resolves.toBe(false);
    await expect(
      integration.runTask(new PaperlessTask('start')),
    ).rejects.toMatchObject({ response: { status: 401 }, retryable: false });
  });

  it('asks the poller to retry when the server is down', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('failed'));

    await expect(
      paperless().runTask(new PaperlessTask('start')),
    ).rejects.toMatchObject({
      message: "Paperless-ngx can't be reached: failed",
      retryable: true,
    });
  });
});
