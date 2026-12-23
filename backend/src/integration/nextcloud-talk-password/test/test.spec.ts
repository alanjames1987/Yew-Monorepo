// Unit tests for the Nextcloud Talk integration. global.fetch is mocked - no
// real Nextcloud server.

import {
  NextcloudTalkIntegration,
  NextcloudTalkTask,
  NextcloudTalkTaskPayload,
  messageExternalId,
  normalizeServerUrl,
  parseConversationFilter,
  renderMessage,
  roomMatches,
} from '../src/main';

const SERVER = 'https://cloud.example.com';
const ROOM_PATH = '/ocs/v2.php/apps/spreed/api/v4/room';
const CHAT_PATH = (token: string) =>
  `/ocs/v2.php/apps/spreed/api/v1/chat/${token}`;

const HOMELAB = {
  token: 'abcd1234',
  type: 2,
  name: 'Homelab',
  displayName: 'Homelab',
  lastActivity: 1765260000,
  lastMessage: { id: 105 },
};
const DIRECT = {
  token: 'dm000001',
  type: 1,
  name: 'meagan',
  displayName: 'Meagan',
  lastActivity: 1765250000,
  lastMessage: { id: 60 },
};
const CHANGELOG = {
  token: 'changelg',
  type: 4,
  name: 'Talk updates',
  displayName: 'Talk updates',
  lastActivity: 1765200000,
  lastMessage: { id: 3 },
};

const message = (
  id: number,
  text: string,
  extra: Record<string, any> = {},
) => ({
  id,
  token: HOMELAB.token,
  actorType: 'users',
  actorId: 'alan',
  actorDisplayName: 'Alan James',
  timestamp: 1765260000 + id,
  message: text,
  messageParameters: [],
  systemMessage: '',
  messageType: 'comment',
  expirationTimestamp: 0,
  threadId: id,
  ...extra,
});

const system = (id: number, kind: string, parent?: any) =>
  message(id, `{actor} ${kind}`, {
    systemMessage: kind,
    messageType: 'system',
    ...(parent ? { parent } : {}),
  });

interface ChatPage {
  messages: any[];
  lastGiven?: number;
}

type Route = any | number | ChatPage[] | ((url: URL) => any);

// Answers each request by its exact path. A number is an HTTP error; on a
// chat path an array
// of ChatPage is served one page per request, then 304.
const mockFetch = (routes: Record<string, Route>) => {
  const served: Record<string, number> = {};
  return jest.fn(async (input: string) => {
    const url = new URL(input);
    const route = routes[url.pathname];
    if (route === undefined) {
      throw new Error(`Unexpected request ${url.pathname}`);
    }
    if (typeof route === 'number') {
      return {
        ok: false,
        status: route,
        headers: { get: () => (route === 429 ? '7' : null) },
        text: async () => 'error',
      };
    }
    if (Array.isArray(route) && url.pathname.includes('/chat/')) {
      const index = served[url.pathname] ?? 0;
      served[url.pathname] = index + 1;
      const page = route[index];
      if (!page) {
        return {
          ok: false,
          status: 304,
          headers: { get: () => null },
          text: async () => '',
        };
      }
      return {
        ok: true,
        status: 200,
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'x-chat-last-given' && page.lastGiven
              ? String(page.lastGiven)
              : null,
        },
        json: async () => ({ ocs: { data: page.messages } }),
      };
    }
    const body = typeof route === 'function' ? route(url) : route;
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({ ocs: { data: body } }),
    };
  });
};

const makeIntegration = (
  options: {
    conversations?: string;
    syncState?: Record<string, any>;
    forceRefetch?: boolean;
    known?: string[];
    states?: Record<string, any>;
  } = {},
) =>
  new NextcloudTalkIntegration(
    {
      serverUrl: `${SERVER}/`,
      username: 'alan',
      appPassword: 'app-pass',
      conversations: options.conversations || '',
      __syncState: options.syncState || {},
      ...(options.forceRefetch ? { __forceRefetch: true } : {}),
    } as any,
    undefined,
    undefined,
    'ui-1',
    undefined,
    async (ids: string[]) =>
      new Map(
        ids
          .filter((id) => options.states?.[id])
          .map((id) => [id, options.states![id]]),
      ),
    undefined,
    async (prefix: string) =>
      new Set((options.known || []).filter((id) => id.startsWith(prefix))),
  );

const syncTask = (room: any, afterId?: number) =>
  new NextcloudTalkTask(
    'syncRoom',
    new NextcloudTalkTaskPayload({
      token: room.token,
      roomName: room.displayName,
      roomType: room.type,
      roomActivity: room.lastActivity,
      ...(afterId !== undefined ? { afterId } : {}),
    }),
  );

describe('Nextcloud Talk helpers', () => {
  it('normalizes the server URL', () => {
    expect(normalizeServerUrl('https://cloud.example.com/')).toBe(SERVER);
    expect(normalizeServerUrl('cloud.example.com/index.php/')).toBe(SERVER);
  });

  it('matches conversations by name, token or link', () => {
    const filter = parseConversationFilter(
      'homelab, https://cloud.example.com/call/DM000001',
    );
    expect(filter).toEqual(['homelab', 'dm000001']);
    expect(roomMatches(HOMELAB, filter)).toBe(true);
    expect(roomMatches(DIRECT, filter)).toBe(true);
    expect(
      roomMatches(
        { ...HOMELAB, token: 'x', name: 'Work', displayName: 'Work' },
        filter,
      ),
    ).toBe(false);
    expect(roomMatches(HOMELAB, [])).toBe(true);
  });

  it('fills in mentions and file names', () => {
    expect(
      renderMessage({
        message: 'Hey {mention-user1}, see {file}',
        messageParameters: {
          'mention-user1': { type: 'user', id: 'meagan', name: 'Meagan' },
          file: { type: 'file', id: '9', name: 'plan.pdf' },
        },
      }),
    ).toBe('Hey @Meagan, see plan.pdf');
  });
});

describe('NextcloudTalkIntegration', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('signs in with basic auth, never marks anything read, and validates', async () => {
    const fetchMock = mockFetch({
      '/ocs/v2.php/cloud/user': { id: 'alan' },
      [ROOM_PATH]: [],
    });
    global.fetch = fetchMock as any;

    await expect(makeIntegration().validateAuthentication()).resolves.toBe(
      true,
    );
    const [url, init] = fetchMock.mock.calls[0] as any;
    expect(url.startsWith(`${SERVER}/ocs/`)).toBe(true);
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from('alan:app-pass').toString('base64')}`,
    );
    expect(init.headers['OCS-APIRequest']).toBe('true');
  });

  it('fails validation on a wrong password', async () => {
    global.fetch = mockFetch({ '/ocs/v2.php/cloud/user': 401 }) as any;
    await expect(makeIntegration().validateAuthentication()).resolves.toBe(
      false,
    );
  });

  it('start queues every conversation but the changelog, new ones from the beginning', async () => {
    global.fetch = mockFetch({
      [ROOM_PATH]: [HOMELAB, DIRECT, CHANGELOG],
    }) as any;
    const result = await makeIntegration({
      syncState: {
        [`room:${DIRECT.token}`]: { lastId: 60, activity: DIRECT.lastActivity },
      },
    }).runTask(new NextcloudTalkTask('start', new NextcloudTalkTaskPayload()));

    expect(result.tasks!.map((task) => task.payload.token)).toEqual([
      HOMELAB.token,
      DIRECT.token,
    ]);
    expect(result.tasks![0].payload.afterId).toBeUndefined();
  });

  it('start reads a conversation that looks unchanged, since an edit or delete changes neither its activity nor its last message (lwajTcxC)', async () => {
    global.fetch = mockFetch({ [ROOM_PATH]: [DIRECT] }) as any;
    const result = await makeIntegration({
      syncState: {
        [`room:${DIRECT.token}`]: { lastId: 60, activity: DIRECT.lastActivity },
      },
    }).runTask(new NextcloudTalkTask('start', new NextcloudTalkTaskPayload()));
    expect(result.tasks).toHaveLength(1);
  });

  it('start leaves a conversation alone while it is being read in steps', async () => {
    global.fetch = mockFetch({ [ROOM_PATH]: [HOMELAB] }) as any;
    const result = await makeIntegration({
      syncState: {
        [`room:${HOMELAB.token}`]: {
          lastId: 10,
          activity: HOMELAB.lastActivity,
          continuingAt: new Date().toISOString(),
        },
      },
    }).runTask(new NextcloudTalkTask('start', new NextcloudTalkTaskPayload()));
    expect(result.tasks).toHaveLength(0);
  });

  it('start with a forced re-sync reads every conversation from the beginning', async () => {
    global.fetch = mockFetch({ [ROOM_PATH]: [DIRECT] }) as any;
    const result = await makeIntegration({
      forceRefetch: true,
      syncState: {
        [`room:${DIRECT.token}`]: { lastId: 60, activity: DIRECT.lastActivity },
      },
    }).runTask(new NextcloudTalkTask('start', new NextcloudTalkTaskPayload()));
    expect(result.tasks![0].payload.afterId).toBe(0);
  });

  it('start removes the messages of conversations no longer indexed', async () => {
    global.fetch = mockFetch({ [ROOM_PATH]: [HOMELAB, DIRECT] }) as any;
    const gone = messageExternalId('oldroom1', 7);
    const result = await makeIntegration({
      conversations: 'Homelab',
      known: [
        messageExternalId(HOMELAB.token, 1),
        messageExternalId(DIRECT.token, 2),
        gone,
      ],
      syncState: {
        [`room:${HOMELAB.token}`]: {
          lastId: 105,
          activity: HOMELAB.lastActivity,
        },
      },
    }).runTask(new NextcloudTalkTask('start', new NextcloudTalkTaskPayload()));

    expect(result.output.map((item) => item.id).sort()).toEqual(
      [messageExternalId(DIRECT.token, 2), gone].sort(),
    );
    expect(result.output.every((item) => item.deleted)).toBe(true);
    expect(result.syncState).toEqual({
      [`room:${DIRECT.token}`]: null,
      'room:oldroom1': null,
    });
  });

  it('syncRoom indexes messages with title, reply context, link and identities', async () => {
    const fetchMock = mockFetch({
      [CHAT_PATH(HOMELAB.token)]: [
        {
          lastGiven: 104,
          messages: [
            message(101, 'Is the backup done?', {
              actorId: 'meagan',
              actorDisplayName: 'Meagan',
            }),
            message(102, 'Yes, {mention-user1}', {
              messageParameters: {
                'mention-user1': { type: 'user', id: 'meagan', name: 'Meagan' },
              },
              parent: message(101, 'Is the backup done?', {
                actorId: 'meagan',
                actorDisplayName: 'Meagan',
              }),
            }),
            system(103, 'call_started'),
            message(104, '{file}', {
              messageParameters: {
                file: { type: 'file', id: '5', name: 'backup.log' },
              },
            }),
          ],
        },
      ],
    });
    global.fetch = fetchMock as any;

    const result = await makeIntegration().runTask(syncTask(HOMELAB));

    const url = new URL((fetchMock.mock.calls[0] as any)[0]);
    expect(url.searchParams.get('lookIntoFuture')).toBe('1');
    expect(url.searchParams.get('lastKnownMessageId')).toBe('0');
    expect(url.searchParams.get('setReadMarker')).toBe('0');
    expect(url.searchParams.get('markNotificationsAsRead')).toBe('0');
    expect(url.searchParams.get('timeout')).toBe('0');

    expect(result.output.map((item) => item.id)).toEqual([
      messageExternalId(HOMELAB.token, 101),
      messageExternalId(HOMELAB.token, 102),
      messageExternalId(HOMELAB.token, 104),
    ]);
    const reply = result.output[1];
    expect(reply.content.title).toBe('Alan James in Homelab');
    expect(reply.content.body).toBe(
      '> Meagan: Is the backup done?\n\nYes, @Meagan',
    );
    expect(reply.content.source).toBe(
      `${SERVER}/call/${HOMELAB.token}#message_102`,
    );
    expect(reply.timestamp).toEqual(new Date((1765260000 + 102) * 1000));
    expect(reply.content.identities).toEqual([
      { value: 'alan james', role: 'sender' },
      { value: 'alan', role: 'sender' },
      { value: 'meagan', role: 'participant' },
    ]);
    expect(result.output[2].content.body).toBe('backup.log');
    expect(result.tasks).toHaveLength(0);
    expect(result.syncState).toEqual({
      [`room:${HOMELAB.token}`]: {
        lastId: 104,
        activity: HOMELAB.lastActivity,
        continuingAt: null,
      },
    });
  });

  it('syncRoom reads after the saved id and handles edits and deletes', async () => {
    const fetchMock = mockFetch({
      [CHAT_PATH(HOMELAB.token)]: [
        {
          lastGiven: 112,
          messages: [
            system(
              110,
              'message_edited',
              message(90, 'Backup runs at 3am now'),
            ),
            system(111, 'message_deleted', { id: 91, deleted: true }),
            message(112, 'Shh', { expirationTimestamp: 1765300000 }),
          ],
        },
      ],
    });
    global.fetch = fetchMock as any;

    const replyTo = { id: 80, author: 'Meagan', text: 'When does it run?' };
    const result = await makeIntegration({
      syncState: { [`room:${HOMELAB.token}`]: { lastId: 105, activity: 1 } },
      states: {
        [messageExternalId(HOMELAB.token, 90)]: {
          content: { metadata: { replyTo } },
        },
      },
    }).runTask(syncTask(HOMELAB));

    const url = new URL((fetchMock.mock.calls[0] as any)[0]);
    expect(url.searchParams.get('lastKnownMessageId')).toBe('105');

    const deleted = result.output.find((item) => item.deleted);
    expect(deleted!.id).toBe(messageExternalId(HOMELAB.token, 91));
    const edited = result.output.find((item) => !item.deleted)!;
    expect(edited.id).toBe(messageExternalId(HOMELAB.token, 90));
    expect(edited.content.body).toBe(
      '> Meagan: When does it run?\n\nBackup runs at 3am now',
    );
    // The expiring message is not kept
    expect(result.output).toHaveLength(2);
  });

  it('syncRoom removes everything before a cleared history', async () => {
    global.fetch = mockFetch({
      [CHAT_PATH(HOMELAB.token)]: [
        {
          lastGiven: 121,
          messages: [
            system(120, 'history_cleared'),
            message(121, 'Fresh start'),
          ],
        },
      ],
    }) as any;

    const result = await makeIntegration({
      known: [
        messageExternalId(HOMELAB.token, 90),
        messageExternalId(HOMELAB.token, 101),
      ],
      syncState: { [`room:${HOMELAB.token}`]: { lastId: 115, activity: 1 } },
    }).runTask(syncTask(HOMELAB));

    expect(
      result.output
        .filter((item) => item.deleted)
        .map((item) => item.id)
        .sort(),
    ).toEqual(
      [
        messageExternalId(HOMELAB.token, 101),
        messageExternalId(HOMELAB.token, 90),
      ].sort(),
    );
    expect(result.output.find((item) => !item.deleted)!.id).toBe(
      messageExternalId(HOMELAB.token, 121),
    );
  });

  it('syncRoom reads in steps and queues the rest', async () => {
    const pages: ChatPage[] = Array.from({ length: 11 }, (_, index) => ({
      lastGiven: (index + 1) * 10,
      messages: [message((index + 1) * 10, `Message ${index + 1}`)],
    }));
    global.fetch = mockFetch({ [CHAT_PATH(HOMELAB.token)]: pages }) as any;

    const result = await makeIntegration().runTask(syncTask(HOMELAB));

    expect(result.output).toHaveLength(10);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks![0].payload.afterId).toBe(100);
    const state = result.syncState![`room:${HOMELAB.token}`];
    expect(state.lastId).toBe(100);
    expect(state.continuingAt).toEqual(expect.any(String));
  });

  it('syncRoom continues after skipped messages using the last-given id', async () => {
    global.fetch = mockFetch({
      [CHAT_PATH(HOMELAB.token)]: [{ lastGiven: 140, messages: [] }],
    }) as any;
    const result = await makeIntegration({
      syncState: { [`room:${HOMELAB.token}`]: { lastId: 130, activity: 1 } },
    }).runTask(syncTask(HOMELAB));
    expect(result.output).toHaveLength(0);
    expect(result.syncState![`room:${HOMELAB.token}`].lastId).toBe(140);
  });

  it('syncRoom titles direct messages by who wrote to whom', async () => {
    global.fetch = mockFetch({
      [CHAT_PATH(DIRECT.token)]: [
        {
          lastGiven: 2,
          messages: [
            message(1, 'Dinner?', { token: DIRECT.token }),
            message(2, 'Sure', {
              token: DIRECT.token,
              actorId: 'meagan',
              actorDisplayName: 'Meagan',
            }),
          ],
        },
      ],
    }) as any;
    const result = await makeIntegration().runTask(syncTask(DIRECT));
    expect(result.output.map((item) => item.content.title)).toEqual([
      'Alan James to Meagan',
      'Meagan (direct message)',
    ]);
  });

  it('syncRoom skips a conversation Talk refuses, without failing', async () => {
    global.fetch = mockFetch({ [CHAT_PATH(HOMELAB.token)]: 412 }) as any;
    const result = await makeIntegration().runTask(syncTask(HOMELAB));
    expect(result.output).toHaveLength(0);
    expect(result.syncState).toBeUndefined();
  });

  it('throws 401 for reauth and 429 with Retry-After', async () => {
    global.fetch = mockFetch({ [ROOM_PATH]: 401 }) as any;
    await expect(
      makeIntegration().runTask(
        new NextcloudTalkTask('start', new NextcloudTalkTaskPayload()),
      ),
    ).rejects.toMatchObject({ response: { status: 401 } });

    global.fetch = mockFetch({ [CHAT_PATH(HOMELAB.token)]: 429 }) as any;
    await expect(
      makeIntegration().runTask(syncTask(HOMELAB)),
    ).rejects.toMatchObject({
      response: { status: 429, headers: { 'retry-after': '7' } },
    });
  });
});
