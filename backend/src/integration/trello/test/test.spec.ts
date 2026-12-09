// Unit tests for the Trello integration. global.fetch is mocked - no real
// Trello account.

import {
  TrelloIntegration,
  TrelloAuthCredentials,
  TrelloTask,
  TrelloTaskPayload,
  boardMatches,
  cardExternalId,
  parseBoardFilter,
  trelloIdTimestamp,
} from '../src/main';

const BOARD = {
  id: 'b1',
  name: 'Yew Search',
  url: 'https://trello.com/b/eeXNaXff/yew-search',
  shortLink: 'eeXNaXff',
  dateLastActivity: '2026-12-09T00:00:00.000Z',
};
const OTHER_BOARD = {
  id: 'b2',
  name: 'House',
  url: 'https://trello.com/b/zzzz/house',
  shortLink: 'zzzz',
  dateLastActivity: '2026-12-01T00:00:00.000Z',
};

// 0x6aa952be = 2026-09-15T14:14:22Z
const CARD = {
  id: '6aa952be3d34c78ff15d0259',
  name: 'Feature: Add password reset',
  desc: 'People need to reset a forgotten password.',
  idList: 'l1',
  labels: [{ name: 'Backend' }],
  due: '2026-12-20T12:00:00.000Z',
  dueComplete: false,
  url: 'https://trello.com/c/DMnoZrNk/124-feature-add-password-reset',
  shortLink: 'DMnoZrNk',
  members: [{ fullName: 'Alan James', username: 'alanjames1987' }],
  checklists: [
    {
      name: 'Steps',
      checkItems: [
        { name: 'Send link', state: 'incomplete', pos: 2 },
        { name: 'Design email', state: 'complete', pos: 1 },
      ],
    },
  ],
  attachments: [{ name: 'mockup.png', url: 'https://example.com/m.png' }],
};

const COMMENT = {
  id: 'a1',
  date: '2026-12-09T06:55:21.662Z',
  data: {
    text: 'We cannot setup an MX server.',
    card: { id: CARD.id },
  },
  memberCreator: { fullName: 'Alan James', username: 'alanjames1987' },
};

type Routes = Record<string, any>;

// Answers each request by the first route whose key the path starts with
const mockFetch = (routes: Routes) =>
  jest.fn(async (url: string) => {
    const path = new URL(url).pathname.replace('/1', '');
    const key = Object.keys(routes).find((route) => path === route);
    if (key === undefined) {
      throw new Error(`Unexpected request ${path}`);
    }
    const body = routes[key];
    if (typeof body === 'number') {
      return {
        ok: false,
        status: body,
        headers: { get: () => (body === 429 ? '7' : null) },
        text: async () => 'error',
        json: async () => ({}),
      } as any;
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => body,
    } as any;
  });

const boardRoutes = (cards: any[] = [CARD], comments: any[] = [COMMENT]) => ({
  '/members/me/boards': [BOARD, OTHER_BOARD],
  '/boards/b1/lists': [{ id: 'l1', name: 'Do Next' }],
  '/boards/b1/cards': cards,
  '/boards/b1/actions': comments,
});

const makeIntegration = (
  options: {
    boards?: string;
    syncState?: Record<string, any>;
    known?: string[];
    states?: Map<string, any>;
    forceRefetch?: boolean;
  } = {},
) => {
  const credentials: any = new TrelloAuthCredentials({
    apiKey: 'key',
    token: 'token',
    boards: options.boards ?? '',
  });
  credentials.__syncState = options.syncState || {};
  credentials.__forceRefetch = options.forceRefetch || false;
  const known = options.known || [];
  return new TrelloIntegration(
    credentials,
    undefined,
    undefined,
    'user-integration-1',
    undefined,
    async () => options.states || new Map(),
    undefined,
    async (prefix: string) =>
      new Set(known.filter((id) => id.startsWith(prefix))),
  );
};

const syncBoardTask = () =>
  new TrelloTask(
    'syncBoard',
    new TrelloTaskPayload({
      boardId: 'b1',
      boardName: 'Yew Search',
      boardActivity: BOARD.dateLastActivity,
    }),
  );

describe('Trello helpers', () => {
  it('reads board links, short links and names from the Boards field', () => {
    expect(
      parseBoardFilter(' https://trello.com/b/eeXNaXff/yew-search , House,, '),
    ).toEqual(['eexnaxff', 'house']);
  });

  it('matches a board by id, short link or name, and everything when empty', () => {
    expect(boardMatches(BOARD, ['eexnaxff'])).toBe(true);
    expect(boardMatches(BOARD, ['yew search'])).toBe(true);
    expect(boardMatches(BOARD, ['b1'])).toBe(true);
    expect(boardMatches(BOARD, ['house'])).toBe(false);
    expect(boardMatches(BOARD, [])).toBe(true);
  });

  it('dates a card from its id', () => {
    expect(trelloIdTimestamp(CARD.id)?.toISOString()).toBe(
      '2026-09-15T14:14:22.000Z',
    );
    expect(trelloIdTimestamp('')).toBeNull();
  });
});

describe('TrelloIntegration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the key and token in a header, not the URL', async () => {
    const fetchMock = mockFetch({
      '/members/me': { id: 'm1', username: 'alan' },
    });
    global.fetch = fetchMock as any;

    await expect(makeIntegration().validateAuthentication()).resolves.toBe(
      true,
    );
    const [url, init] = fetchMock.mock.calls[0] as any;
    expect(url).not.toContain('token');
    expect(init.headers.Authorization).toBe(
      'OAuth oauth_consumer_key="key", oauth_token="token"',
    );
  });

  it('fails validation on a bad token', async () => {
    global.fetch = mockFetch({ '/members/me': 401 }) as any;
    await expect(makeIntegration().validateAuthentication()).resolves.toBe(
      false,
    );
  });

  it('start queues a sync for every board on a first sync', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const result = await makeIntegration().runTask(
      new TrelloTask('start', new TrelloTaskPayload()),
    );

    expect(result.output).toEqual([]);
    expect(result.tasks?.map((task) => task.payload.boardId)).toEqual([
      'b1',
      'b2',
    ]);
    expect(result.tasks?.[0].type).toBe('syncBoard');
    expect(result.tasks?.[0].payload.boardActivity).toBe(
      BOARD.dateLastActivity,
    );
  });

  it('start only syncs the boards named in the Boards field', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const result = await makeIntegration({
      boards: 'https://trello.com/b/eeXNaXff/yew-search',
    }).runTask(new TrelloTask('start', new TrelloTaskPayload()));

    expect(result.tasks?.map((task) => task.payload.boardId)).toEqual(['b1']);
  });

  it('start skips a board with no activity since its last sync', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const recent = new Date().toISOString();
    const result = await makeIntegration({
      syncState: {
        'board:b1': { activity: BOARD.dateLastActivity, syncedAt: recent },
        'board:b2': { activity: 'older', syncedAt: recent },
      },
    }).runTask(new TrelloTask('start', new TrelloTaskPayload()));

    expect(result.tasks?.map((task) => task.payload.boardId)).toEqual(['b2']);
  });

  it('start reads a quiet board again once a day', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const result = await makeIntegration({
      boards: 'Yew Search',
      syncState: {
        'board:b1': {
          activity: BOARD.dateLastActivity,
          syncedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    }).runTask(new TrelloTask('start', new TrelloTaskPayload()));

    expect(result.tasks?.map((task) => task.payload.boardId)).toEqual(['b1']);
  });

  it('start syncs every board on a forced re-sync', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const recent = new Date().toISOString();
    const result = await makeIntegration({
      forceRefetch: true,
      syncState: {
        'board:b1': { activity: BOARD.dateLastActivity, syncedAt: recent },
        'board:b2': {
          activity: OTHER_BOARD.dateLastActivity,
          syncedAt: recent,
        },
      },
    }).runTask(new TrelloTask('start', new TrelloTaskPayload()));

    expect(result.tasks).toHaveLength(2);
  });

  it('start removes the cards of boards no longer indexed', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const result = await makeIntegration({
      boards: 'Yew Search',
      known: [cardExternalId('b1', 'c1'), cardExternalId('b2', 'c2')],
    }).runTask(new TrelloTask('start', new TrelloTaskPayload()));

    expect(result.output).toEqual([
      expect.objectContaining({ id: 'trello:b2:c2', deleted: true }),
    ]);
    expect(result.syncState).toEqual({ 'board:b2': null });
  });

  it('syncBoard turns a card into one searchable record', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const result = await makeIntegration().runTask(syncBoardTask());

    expect(result.output).toHaveLength(1);
    const [output] = result.output;
    expect(output.id).toBe(`trello:b1:${CARD.id}`);
    expect(output.code).toBe(200);
    expect(output.timestamp?.toISOString()).toBe('2026-09-15T14:14:22.000Z');
    expect(output.content.title).toBe('Feature: Add password reset');
    expect(output.content.source).toBe(CARD.url);
    expect(output.content.body).toBe(
      [
        'Board: Yew Search · List: Do Next',
        'Labels: Backend',
        'Due: 2026-12-20',
        'People need to reset a forgotten password.',
        'Checklist: Steps\n- [x] Design email\n- [ ] Send link',
        'Comments:\nAlan James, 2026-12-09: We cannot setup an MX server.',
        'Attachments: mockup.png',
      ].join('\n\n'),
    );
    expect(output.content.identities).toEqual([
      { value: 'alan james', role: 'participant' },
      { value: 'alanjames1987', role: 'participant' },
    ]);
    expect(output.content.metadata).toMatchObject({
      boardId: 'b1',
      listName: 'Do Next',
      labels: ['Backend'],
    });
    expect(output.searchableText).toContain('MX server');
    expect(result.syncState?.['board:b1']).toMatchObject({
      activity: BOARD.dateLastActivity,
    });
  });

  it('syncBoard skips a card whose text has not changed', async () => {
    global.fetch = mockFetch(boardRoutes()) as any;
    const first = await makeIntegration().runTask(syncBoardTask());
    const [saved] = first.output;

    const states = new Map([
      [
        saved.id,
        {
          externalId: saved.id,
          externalTimestamp: saved.timestamp,
          createdAt: new Date(),
          content: saved.content,
          searchableText: saved.searchableText,
        },
      ],
    ]);
    const second = await makeIntegration({ states }).runTask(syncBoardTask());
    expect(second.output).toEqual([]);
  });

  it('syncBoard saves a card again when a comment is added', async () => {
    global.fetch = mockFetch(boardRoutes(undefined, [])) as any;
    const first = await makeIntegration().runTask(syncBoardTask());
    const [saved] = first.output;
    const states = new Map([
      [saved.id, { ...saved, searchableText: saved.searchableText }],
    ]);

    global.fetch = mockFetch(boardRoutes()) as any;
    const second = await makeIntegration({ states: states as any }).runTask(
      syncBoardTask(),
    );
    expect(second.output).toHaveLength(1);
    expect(second.output[0].content.body).toContain('MX server');
  });

  it('syncBoard removes cards that were archived or deleted', async () => {
    global.fetch = mockFetch(boardRoutes([CARD], [])) as any;
    const result = await makeIntegration({
      known: [cardExternalId('b1', CARD.id), cardExternalId('b1', 'gone')],
    }).runTask(syncBoardTask());

    expect(result.output.filter((output) => output.deleted)).toEqual([
      expect.objectContaining({ id: 'trello:b1:gone', deleted: true }),
    ]);
  });

  it('a 401 is passed on so the integration is marked for reauth', async () => {
    global.fetch = mockFetch({ '/members/me/boards': 401 }) as any;
    await expect(
      makeIntegration().runTask(
        new TrelloTask('start', new TrelloTaskPayload()),
      ),
    ).rejects.toMatchObject({ response: { status: 401 } });
  });

  it('a 429 carries Retry-After for the retry', async () => {
    global.fetch = mockFetch({
      '/members/me/boards': [BOARD],
      '/boards/b1/lists': 429,
    }) as any;
    await expect(
      makeIntegration().runTask(syncBoardTask()),
    ).rejects.toMatchObject({
      response: { status: 429, headers: { 'retry-after': '7' } },
    });
  });
});
