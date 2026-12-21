import { MicrosoftTeamsIntegration } from '../src/main';
import { ChatTask } from '../../_base/chat';
import { ContentState } from '../../_base/main';

// Teams answering like Microsoft Graph's API reference

const GRAPH = 'https://graph.microsoft.com/v1.0';

const post = (id: string, text: string, at: string, fields: object = {}) => {
  return {
    id,
    messageType: 'message',
    createdDateTime: at,
    lastModifiedDateTime: at,
    deletedDateTime: null,
    webUrl: `https://teams.microsoft.com/l/message/${id}`,
    from: { user: { displayName: 'Ada L' } },
    body: { contentType: 'html', content: `<p>${text}</p>` },
    ...fields,
  };
};

describe('MicrosoftTeamsIntegration', () => {
  let channelPosts: (ReturnType<typeof post> & {
    replies?: ReturnType<typeof post>[];
  })[];
  let chatMessages: ReturnType<typeof post>[];
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    channelPosts = [
      post('p1', 'Release on Friday?', '2026-12-20T09:00:00Z', {
        replies: [
          post('r1', 'Yes', '2026-12-20T09:05:00Z', {
            from: { user: { displayName: 'Bob' } },
          }),
        ],
      }),
      post('p2', '', '2026-12-20T10:00:00Z', {
        deletedDateTime: '2026-12-20T11:00:00Z',
        replies: [post('r2', 'What was deleted?', '2026-12-20T10:30:00Z')],
      }),
      post('p3', 'Bob joined', '2026-12-20T08:00:00Z', {
        messageType: 'systemEventMessage',
      }),
    ];
    // Newest first, as asked for
    chatMessages = [
      post('c3', 'See you', '2026-12-21T18:00:00Z'),
      post('c2', 'Lunch at noon?', '2026-12-21T09:00:00Z'),
      post('c1', 'Morning', '2026-12-20T08:00:00Z'),
    ];
    saved = new Map();
    syncState = {};
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));
      const path = url.pathname.replace('/v1.0', '');
      if (path === '/me') {
        return Response.json({ id: 'me-id' });
      }
      if (path === '/me/joinedTeams') {
        return Response.json({
          value: [{ id: 'team-1', displayName: 'Product' }],
        });
      }
      if (path === '/teams/team-1/channels') {
        return Response.json({
          value: [{ id: '19:general@thread.tacv2', displayName: 'General' }],
        });
      }
      if (path === '/me/chats') {
        return Response.json({
          value: [
            {
              id: '19:chat@unq.gbl.spaces',
              topic: null,
              members: [
                { userId: 'me-id', displayName: 'Me' },
                { userId: 'bob-id', displayName: 'Bob' },
              ],
            },
          ],
        });
      }
      if (path.startsWith('/teams/team-1/channels/')) {
        expect(url.searchParams.get('$expand')).toBe('replies');
        return Response.json({ value: channelPosts });
      }
      // Two chat messages a page
      const skip = Number(url.searchParams.get('skip') ?? 0);
      const more = skip + 2 < chatMessages.length;
      return Response.json({
        value: chatMessages.slice(skip, skip + 2),
        ...(more
          ? { '@odata.nextLink': `${GRAPH}/chats/x/messages?skip=${skip + 2}` }
          : {}),
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function sync() {
    const outcomes: string[] = [];
    const queue = [new ChatTask('start')];
    while (queue.length > 0) {
      const result = await new MicrosoftTeamsIntegration(
        {
          accessToken: 'token',
          refreshToken: 'refresh',
          __syncState: { ...syncState },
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
      Object.assign(syncState, result.syncState ?? {});
      result.output.forEach((output) => {
        const id = output.id.split(':').pop();
        outcomes.push(`${output.deleted ? 'removed' : 'saved'} ${id}`);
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
    return outcomes.sort();
  }

  const find = (suffix: string) => {
    return [...saved.values()].find(({ externalId }) => {
      return externalId.endsWith(suffix);
    }).content;
  };

  it('indexes channel threads and chat days, without system or deleted posts', async () => {
    await expect(sync()).resolves.toEqual([
      'saved 2026-12-20',
      'saved 2026-12-21',
      'saved p1',
      'saved p2',
    ]);

    expect(find(':p1')).toMatchObject({
      title: 'Ada L in Product / General',
      body: 'Release on Friday?\n\nBob: Yes',
      source: 'https://teams.microsoft.com/l/message/p1',
    });
    expect(find(':p2').body).toBe('What was deleted?');
    // The day split over two pages is one result
    expect(find('2026-12-21')).toMatchObject({
      title: 'Ada L with Bob',
      body: 'Lunch at noon?\n\nAda L: See you',
    });
  });

  it('saves edits and removes deleted threads and days', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    channelPosts[0].replies[0] = post(
      'r1',
      'Yes, at 5',
      '2026-12-20T09:05:00Z',
      {
        lastModifiedDateTime: '2026-12-21T12:00:00Z',
      },
    );
    channelPosts.splice(1, 1);
    chatMessages.pop();

    await expect(sync()).resolves.toEqual([
      'removed 2026-12-20',
      'removed p2',
      'saved p1',
    ]);
  });
});
