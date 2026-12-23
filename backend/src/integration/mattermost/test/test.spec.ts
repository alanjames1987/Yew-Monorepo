import { MattermostIntegration } from '../src/main';
import { ChatTask } from '../../_base/chat';
import { ContentState } from '../../_base/main';

// Answers shaped like a real Mattermost 12.2 server's. Syncing as a whole was
// also run against one; this covers how its answers are read.

const ME = 'u-ada';
const post = (id: string, fields: Record<string, unknown> = {}) => {
  return {
    id,
    root_id: '',
    original_id: '',
    user_id: ME,
    message: `Message ${id}`,
    type: '',
    create_at: 1000,
    update_at: 1000,
    delete_at: 0,
    reply_count: 0,
    ...fields,
  };
};
const list = (posts: ReturnType<typeof post>[]) => {
  return {
    order: posts.map(({ id }) => {
      return id;
    }),
    posts: Object.fromEntries(
      posts.map((item) => {
        return [item.id, item];
      }),
    ),
  };
};

describe('MattermostIntegration', () => {
  let answers: Record<string, unknown>;
  let requests: string[];
  let saved: Map<string, ContentState>;

  beforeEach(() => {
    answers = {
      '/users/me': { id: ME },
      '/users/me/channels': [
        {
          id: 'c-ops',
          type: 'P',
          name: 'ops',
          display_name: 'Operations',
          delete_at: 0,
        },
        {
          id: 'c-dm',
          type: 'D',
          name: `u-bob__${ME}`,
          display_name: '',
          delete_at: 0,
        },
        {
          id: 'c-old',
          type: 'O',
          name: 'old',
          display_name: 'Old',
          delete_at: 5,
        },
      ],
      '/channels/c-ops/posts?collapsedThreads=true&page=0': list([
        post('p-2', { message: 'Lunch?', create_at: 3000, update_at: 3000 }),
        post('p-1', { reply_count: 1, update_at: 2500 }),
        post('p-join', { type: 'system_join_channel' }),
      ]),
      '/posts/p-1/thread': list([
        post('p-1', { message: 'Build is down', update_at: 2500 }),
        post('r-1', {
          root_id: 'p-1',
          user_id: 'u-bob',
          message: '',
          create_at: 2000,
          props: { attachments: [{ title: 'Alert', text: 'CPU at 100%' }] },
          metadata: { files: [{ name: 'graph.png' }] },
        }),
      ]),
    };
    requests = [];
    saved = new Map();
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      url.searchParams.delete('per_page');
      url.searchParams.sort();
      const path = `${url.pathname.replace('/chat/api/v4', '')}${url.search}`;
      requests.push(path);
      if (path === '/users/ids') {
        const ids = JSON.parse(String(init.body)) as string[];
        return Response.json(
          ids.map((id) => {
            return id === ME
              ? {
                  id,
                  username: 'ada',
                  first_name: 'Ada',
                  last_name: 'L',
                  email: 'ada@example.com',
                }
              : { id, username: 'bob' };
          }),
        );
      }
      return path in answers
        ? Response.json(answers[path])
        : Response.json(list([]));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function run(task: ChatTask, credentials = {}) {
    return new MattermostIntegration(
      {
        serverUrl: 'https://example.com/chat/',
        apiToken: 'secret',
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
    ).runTask(task);
  }

  it('lists channels, naming a direct message after the other person', async () => {
    const result = await run(new ChatTask('start'), {
      includeDirectMessages: true,
    });

    expect(
      result.tasks.map((task) => {
        return task.payload.channel;
      }),
    ).toEqual([
      { id: 'c-ops', name: 'Operations', handle: 'ops', isDirect: false },
      { id: 'c-dm', name: 'bob', isDirect: true },
    ]);
  });

  it.each(['ops', 'Operations', '#ops'])(
    'chooses a channel by its address or its display name (%s)',
    async (channels) => {
      const result = await run(new ChatTask('start'), { channels });

      expect(
        result.tasks.map((task) => {
          return task.payload.channel.id;
        }),
      ).toEqual(['c-ops']);
    },
  );

  it('reads a whole channel, with threads, attachments and files', async () => {
    const channel = { id: 'c-ops', name: 'Operations', isDirect: false };
    const result = await run(new ChatTask('readChannel', { channel }));

    expect(
      result.output.map(({ content }) => {
        return content.body;
      }),
    ).toEqual([
      'Lunch?',
      'Build is down\n\nbob: Alert\nCPU at 100%\ngraph.png',
    ]);
    expect(result.output[1]).toMatchObject({
      id: 'mattermost:c-ops:p-1',
      content: {
        title: 'Ada L in Operations',
        source: 'https://example.com/chat/_redirect/pl/p-1',
        metadata: { version: '2500' },
      },
    });
    expect(result.syncState).toEqual({
      'channel:c-ops': { changedUntil: 3000 },
    });
  });

  it('then reads only the threads with changes', async () => {
    answers['/channels/c-ops/posts?since=3001'] = list([
      post('r-1', { root_id: 'p-1', update_at: 4000 }),
      post('p-2', { update_at: 4100, delete_at: 4100 }),
      // What an edit leaves behind
      post('old-copy', {
        original_id: 'p-3',
        update_at: 4200,
        delete_at: 4200,
      }),
    ]);
    answers['/posts/p-3/thread'] = list([post('p-3', { message: 'Edited' })]);
    const channel = { id: 'c-ops', name: 'Operations', isDirect: false };

    const result = await run(new ChatTask('readChannel', { channel }), {
      __syncState: { 'channel:c-ops': { changedUntil: 3000 } },
    });

    expect(
      result.output.map(({ id, deleted }) => {
        return `${deleted ? 'removed' : 'saved'} ${id}`;
      }),
    ).toEqual([
      'saved mattermost:c-ops:p-1',
      'saved mattermost:c-ops:p-3',
      'removed mattermost:c-ops:p-2',
    ]);
    expect(result.syncState).toEqual({
      'channel:c-ops': { changedUntil: 4200 },
    });
  });

  it('reads the whole channel when too much changed', async () => {
    answers['/channels/c-ops/posts?since=3001'] = list(
      Array.from({ length: 1000 }, (_, index) => {
        return post(`p-${index}`);
      }),
    );
    const channel = { id: 'c-ops', name: 'Operations', isDirect: false };

    await run(new ChatTask('readChannel', { channel }), {
      __syncState: { 'channel:c-ops': { changedUntil: 3000 } },
    });

    expect(requests).toContain(
      '/channels/c-ops/posts?collapsedThreads=true&page=0',
    );
  });
});
