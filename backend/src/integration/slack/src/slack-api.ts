import { ChatPerson } from '../../_base/chat';
import { ApiClient, ApiError, QueryParameters } from '../../_base/http';

const PAGE_SIZE = 200;
// Slack allows about 50 requests a minute, and says how long to wait
const MAX_WAIT_SECONDS = 60;
const MAX_WAITS = 5;
const PEOPLE_CACHE_MS = 60 * 60 * 1000;

const LOGIN_ERRORS = new Set([
  'account_inactive',
  'invalid_auth',
  'not_authed',
  'token_expired',
  'token_revoked',
]);

export interface SlackChannel {
  id: string;
  name?: string;
  is_im?: boolean;
  is_mpim?: boolean;
  user?: string; // The other person in a direct message
}

export interface SlackMessage {
  ts: string; // When it was sent, and its id in the channel
  thread_ts?: string; // The ts of the message that started the thread
  subtype?: string;
  user?: string;
  username?: string;
  bot_profile?: { name?: string };
  text?: string;
  attachments?: { title?: string; text?: string; fallback?: string }[];
  files?: { title?: string; name?: string }[];
  edited?: { ts: string };
  reply_count?: number;
  latest_reply?: string;
}

interface SlackAnswer {
  ok: boolean;
  error?: string;
  needed?: string; // The missing scope
  response_metadata?: { next_cursor?: string };
}

interface SlackUser {
  name: string;
  real_name?: string;
  profile?: { real_name?: string; display_name?: string; email?: string };
}

/** Slack's Web API. Every error is an HTTP 200 with `ok: false`. */
export class SlackClient {
  private readonly client: ApiClient;
  // Kept between tasks, because nearly every one needs the same people
  private static readonly people = new Map<
    string,
    { person: ChatPerson; readAt: number }
  >();

  constructor(token: string) {
    this.client = new ApiClient('Slack', 'https://slack.com/api', {
      Authorization: `Bearer ${token}`,
    });
  }

  checkLogin(): Promise<{ url: string; team_id: string }> {
    return this.call('auth.test', {});
  }

  async listChannels(types: string): Promise<SlackChannel[]> {
    const channels: SlackChannel[] = [];
    let cursor: string | undefined;
    do {
      const answer = await this.call<{ channels: SlackChannel[] }>(
        'users.conversations',
        { types, exclude_archived: 'true', limit: PAGE_SIZE, cursor },
      );
      channels.push(...answer.channels);
      cursor = answer.response_metadata?.next_cursor || undefined;
    } while (cursor);
    return channels;
  }

  /** Messages in the channel itself, newest first, without the replies. */
  async readHistory(
    channel: string,
    oldest: string,
    cursor?: string,
  ): Promise<{ messages: SlackMessage[]; cursor?: string }> {
    const answer = await this.call<{ messages: SlackMessage[] }>(
      'conversations.history',
      { channel, oldest, limit: PAGE_SIZE, cursor },
    );
    return {
      messages: answer.messages,
      cursor: answer.response_metadata?.next_cursor || undefined,
    };
  }

  /** A thread's messages, oldest first. None when it was deleted. */
  async readThread(channel: string, ts: string): Promise<SlackMessage[]> {
    const messages: SlackMessage[] = [];
    let cursor: string | undefined;
    do {
      try {
        const answer = await this.call<{ messages: SlackMessage[] }>(
          'conversations.replies',
          { channel, ts, limit: PAGE_SIZE, cursor },
        );
        messages.push(...answer.messages);
        cursor = answer.response_metadata?.next_cursor || undefined;
      } catch (error) {
        if (slackErrorCode(error) === 'thread_not_found') {
          return [];
        }
        throw error;
      }
    } while (cursor);
    return messages;
  }

  async readPerson(teamId: string, userId: string): Promise<ChatPerson> {
    const key = `${teamId}:${userId}`;
    const cached = SlackClient.people.get(key);
    if (cached && Date.now() - cached.readAt < PEOPLE_CACHE_MS) {
      return cached.person;
    }
    let person: ChatPerson = { name: userId };
    try {
      const { user } = await this.call<{ user: SlackUser }>('users.info', {
        user: userId,
      });
      person = {
        name:
          user.profile?.display_name ||
          user.profile?.real_name ||
          user.real_name ||
          user.name,
        username: user.name,
        email: user.profile?.email,
      };
    } catch (error) {
      // Someone from another company, in a shared channel
      if (
        !['user_not_found', 'user_not_visible'].includes(slackErrorCode(error))
      ) {
        throw error;
      }
    }
    SlackClient.people.set(key, { person, readAt: Date.now() });
    return person;
  }

  private async call<T>(
    method: string,
    query: QueryParameters,
  ): Promise<T & SlackAnswer> {
    const answer = await this.requestWithWaits<T>(method, query);
    if (!answer.ok) {
      const status = LOGIN_ERRORS.has(answer.error) ? 401 : 400;
      throw new ApiError('Slack', status, {}, JSON.stringify(answer), false);
    }
    return answer;
  }

  private async requestWithWaits<T>(
    method: string,
    query: QueryParameters,
  ): Promise<T & SlackAnswer> {
    for (let waits = 0; ; waits++) {
      try {
        return await this.client.getJson<T & SlackAnswer>(`/${method}`, query);
      } catch (error) {
        const seconds = waitSeconds(error);
        // Past this, the poller runs the whole task again later
        if (!seconds || seconds > MAX_WAIT_SECONDS || waits === MAX_WAITS) {
          throw error;
        }
        await new Promise((resolve) => {
          setTimeout(resolve, seconds * 1000);
        });
      }
    }
  }
}

function waitSeconds(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.status !== 429) {
    return null;
  }
  return Number(error.response.headers['retry-after']) || null;
}

function slackErrorCode(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) {
    return undefined;
  }
  return String(error.response.data?.error ?? '');
}
