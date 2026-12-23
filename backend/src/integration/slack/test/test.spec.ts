import { SlackIntegration } from '../src/main';
import { ChatTask, ChatTaskResult } from '../../_base/chat';
import { ContentState } from '../../_base/main';

// A workspace that answers like Slack's API reference. Messages are newest
// first in history, oldest first in a thread.

interface FakeMessage {
  ts: string;
  user?: string;
  text: string;
  subtype?: string;
  thread_ts?: string;
  edited?: { ts: string };
  bot_profile?: { name: string };
}

const DAY = 24 * 60 * 60;
const now = Math.floor(Date.now() / 1000);
const ts = (secondsAgo: number) => {
  return `${now - secondsAgo}.000100`;
};

describe('SlackIntegration', () => {
  let channels: Record<string, FakeMessage[]>;
  let calls: string[];
  let pageSize: number;
  let rateLimited: number;
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(now * 1000);
    channels = {
      C1: [
        { ts: ts(60 * DAY), user: 'U1', text: 'Old news' },
        { ts: ts(3600), user: 'U1', text: 'Is <#C2|ops> down?' },
        { ts: ts(3000), user: 'U2', text: 'Yes, <@U1>', thread_ts: ts(3600) },
        {
          ts: ts(600),
          user: 'U2',
          text: 'Ada joined',
          subtype: 'channel_join',
        },
        {
          ts: ts(60),
          text: 'Deploy done',
          subtype: 'bot_message',
          bot_profile: { name: 'CI' },
        },
      ],
      D1: [{ ts: ts(30), user: 'U2', text: 'Just between us' }],
    };
    calls = [];
    pageSize = 200;
    rateLimited = 0;
    saved = new Map();
    syncState = {};
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      return answer(new URL(String(input)));
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function answer(url: URL): Response {
    const method = url.pathname.replace('/api/', '');
    const query = Object.fromEntries(url.searchParams);
    calls.push(method);
    if (rateLimited > 0) {
      rateLimited--;
      return new Response('', { status: 429, headers: { 'retry-after': '3' } });
    }
    const ok = (body: object) => {
      return Response.json({ ok: true, ...body });
    };
    switch (method) {
      case 'auth.test':
        return ok({ url: 'https://acme.slack.com/', team_id: 'T1' });
      case 'users.conversations':
        return ok({
          channels: [
            { id: 'C1', name: 'general' },
            { id: 'D1', is_im: true, user: 'U2' },
            // Listed, but its history is never readable with a user token
            { id: 'DSB', is_im: true, user: 'USLACKBOT' },
          ].filter(({ is_im }) => {
            return !is_im || query.types.includes('im');
          }),
        });
      case 'users.info':
        return ok({
          user: {
            name: query.user === 'U1' ? 'ada' : 'bob',
            profile: {
              real_name: query.user === 'U1' ? 'Ada L' : 'Bob',
              email: query.user === 'U1' ? 'ada@example.com' : undefined,
            },
          },
        });
      case 'conversations.history':
        // Like the real Slack (checked 2026-12-23): oldest "0" is fine,
        // "0.000000" is not
        if (
          query.oldest &&
          Number(query.oldest) === 0 &&
          query.oldest !== '0'
        ) {
          return Response.json({ ok: false, error: 'invalid_ts_oldest' });
        }
        if (query.channel === 'DSB') {
          return Response.json({ ok: false, error: 'channel_not_found' });
        }
        return ok(history(query));
      case 'conversations.replies':
        return ok({ messages: thread(query.channel, query.ts) });
    }
    return Response.json({ ok: false, error: 'unknown_method' });
  }

  function history(query: Record<string, string>) {
    const roots = channels[query.channel]
      .filter((message) => {
        const isReply = message.thread_ts && message.thread_ts !== message.ts;
        return !isReply && Number(message.ts) > Number(query.oldest);
      })
      .reverse()
      .map((message) => {
        return thread(query.channel, message.ts)[0];
      });
    const start = Number(query.cursor ?? 0);
    const next = start + pageSize;
    return {
      messages: roots.slice(start, next),
      response_metadata: {
        next_cursor: next < roots.length ? String(next) : '',
      },
    };
  }

  function thread(channel: string, rootTs: string): FakeMessage[] {
    const messages = channels[channel].filter((message) => {
      return message.ts === rootTs || message.thread_ts === rootTs;
    });
    const [root, ...replies] = messages;
    if (!root || replies.length === 0) {
      return messages;
    }
    // Like in history, the first message says how many replies there are
    const counts = {
      thread_ts: root.ts,
      reply_count: replies.length,
      latest_reply: replies.at(-1).ts,
    };
    return [{ ...root, ...counts }, ...replies];
  }

  /** Runs a whole sync and saves what it returns, like the poller. */
  async function sync(
    credentials: Record<string, unknown> = {},
  ): Promise<string[]> {
    const outcomes: string[] = [];
    const queue = [new ChatTask('start')];
    while (queue.length > 0) {
      const slack = new SlackIntegration(
        { apiToken: 'xoxp-1', ...credentials, __syncState: syncState },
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
      const running = slack.runTask(queue.shift());
      await jest.runAllTimersAsync();
      const result: ChatTaskResult = await running;
      queue.push(...result.tasks);
      syncState = { ...syncState, ...result.syncState };
      result.output.forEach((output) => {
        if (output.deleted) {
          outcomes.push(`removed ${saved.get(output.id)?.content.body}`);
          saved.delete(output.id);
          return;
        }
        outcomes.push(`saved ${output.content.body.replace(/\n+/g, ' / ')}`);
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

  it('indexes threads and messages, in plain text', async () => {
    await expect(sync()).resolves.toEqual([
      'saved Deploy done',
      'saved Old news',
      'saved Is #ops down? / Bob: Yes, @Ada L',
    ]);

    const thread = saved.get(`slack:C1:${ts(3600)}`);
    expect(thread).toMatchObject({
      externalTimestamp: new Date(Number(ts(3000)) * 1000),
      content: {
        title: 'Ada L in general',
        source: `https://acme.slack.com/archives/C1/p${ts(3600).replace('.', '')}`,
        identities: [
          { value: 'ada@example.com', role: 'sender' },
          { value: 'ada l', role: 'sender' },
          { value: 'ada', role: 'sender' },
          { value: 'bob', role: 'participant' },
        ],
      },
    });
    expect(saved.get(`slack:C1:${ts(60)}`).content.title).toBe('CI in general');
  });

  it('reads only direct messages when asked to', async () => {
    await sync({ includeDirectMessages: true, channels: 'nothing' });

    expect(
      [...saved.values()].map(({ content }) => {
        return content.title;
      }),
    ).toEqual(['Bob with Bob']);
  });

  it('picks up replies, edits and deletions from the last 30 days', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    const [, question, , , bot] = channels.C1;
    channels.C1.push({
      ts: ts(10),
      user: 'U1',
      text: 'Thanks',
      thread_ts: question.ts,
    });
    bot.edited = { ts: ts(5) };
    bot.text = 'Deploy failed';
    channels.C1.shift();

    await expect(sync()).resolves.toEqual([
      'saved Deploy failed',
      'saved Is #ops down? / Bob: Yes, @Ada L / Ada L: Thanks',
    ]);
    expect(saved.size).toBe(3);
  });

  it('notices old deletions once a week, page by page', async () => {
    pageSize = 1;
    await sync();
    channels.C1.shift();
    await expect(sync()).resolves.toEqual([]);

    const eightDaysAgo = (now - 8 * DAY) * 1000;
    syncState['channel:C1'] = { fullyReadAt: eightDaysAgo };

    await expect(sync()).resolves.toEqual(['removed Old news']);
    expect(saved.size).toBe(2);
  });

  it('removes a thread whose messages were all deleted', async () => {
    await sync();
    const [, question, reply] = channels.C1;
    question.subtype = 'tombstone';
    question.text = 'This message was deleted.';
    channels.C1.splice(channels.C1.indexOf(reply), 1);

    await expect(sync()).resolves.toEqual([
      'removed Is #ops down?\n\nBob: Yes, @Ada L',
    ]);
  });

  it('waits when Slack asks it to', async () => {
    rateLimited = 2;

    await expect(sync()).resolves.toHaveLength(3);
    expect(calls.slice(0, 3)).toEqual(['auth.test', 'auth.test', 'auth.test']);
  });

  it('asks to sign in again when the token was revoked', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async () => {
      return Response.json({ ok: false, error: 'token_revoked' });
    });
    const slack = new SlackIntegration({ apiToken: 'xoxp-1' });

    await expect(slack.validateAuthentication()).resolves.toBe(false);
    await expect(slack.runTask(new ChatTask('start'))).rejects.toMatchObject({
      response: { status: 401 },
    });
  });
});
