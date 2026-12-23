import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  stringValue,
} from '../../_base/main';
import {
  ChannelPart,
  ChatChannel,
  ChatIntegration,
  ChatPerson,
  ChatThread,
} from '../../_base/chat';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { SlackClient, SlackMessage } from './slack-api';
import { mentionedUserIds, messageMarkup, toPlainText } from './slack-text';

const DAY_MS = 24 * 60 * 60 * 1000;
// Slack can't list what changed, only what was sent. So every sync reads this
// much again to find edits, replies and deletions, and everything once a week.
const REREAD_MS = 30 * DAY_MS;
const FULL_READ_INTERVAL_MS = 7 * DAY_MS;
// The user id Slack gives Slackbot in every workspace
const SLACKBOT = 'USLACKBOT';

// Other kinds are Slack's own, such as "Ada joined the channel"
const INDEXED_SUBTYPES = new Set([
  undefined,
  'bot_message',
  'file_share',
  'me_message',
  'thread_broadcast',
]);

/** Where the reading of a channel is. It goes from new to old. */
interface Cursor {
  slackCursor: string;
  oldest: string; // Where this reading stops
  readUntil: string; // The oldest message read so far
  startedAt: number;
}

interface State {
  fullyReadAt: number;
}

/** Tasks, results and removed channels are ChatIntegration's job. */
export class SlackIntegration extends ChatIntegration {
  private client: SlackClient;

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    integrationManifest?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      integrationManifest ?? (manifest as IntegrationManifest),
      knownExternalIdsReader,
    );
    this.client = new SlackClient(
      (stringValue(credentials.apiToken) ?? '').trim(),
    );
  }

  protected async checkLogin(): Promise<void> {
    await this.client.checkLogin();
  }

  protected async listChannels(
    includeDirectMessages: boolean,
  ): Promise<ChatChannel[]> {
    const { team_id: teamId } = await this.client.checkLogin();
    const channels = await this.client.listChannels(
      includeDirectMessages
        ? 'public_channel,private_channel,mpim,im'
        : 'public_channel,private_channel',
    );
    const results: ChatChannel[] = [];
    for (const channel of channels) {
      // Slack lists the direct messages with Slackbot, but won't let a
      // user token read them (channel_not_found)
      if (channel.is_im && channel.user === SLACKBOT) {
        continue;
      }
      const name = channel.is_im
        ? (await this.client.readPerson(teamId, channel.user)).name
        : channel.name;
      results.push({
        id: channel.id,
        name: name ?? channel.id,
        isDirect: Boolean(channel.is_im || channel.is_mpim),
      });
    }
    return results;
  }

  protected async readChannel(
    channel: ChatChannel,
    cursor: Cursor | undefined,
    state: State | undefined,
  ): Promise<ChannelPart> {
    const startedAt = cursor?.startedAt ?? Date.now();
    const isRecent =
      state && startedAt - state.fullyReadAt < FULL_READ_INTERVAL_MS;
    const oldest =
      cursor?.oldest ??
      (isRecent ? toTimestamp(startedAt - REREAD_MS) : toTimestamp(0));

    const page = await this.client.readHistory(
      channel.id,
      oldest,
      cursor?.slackCursor,
    );
    const roots = page.messages.filter((message) => {
      // A reply can also be shown in the channel. It belongs to its thread.
      return !message.thread_ts || message.thread_ts === message.ts;
    });
    const changedIds = await this.changedThreadIds(
      channel,
      roots.map((root) => {
        return { id: root.ts, version: threadVersion(root) };
      }),
    );
    const changedRoots = roots.filter((root) => {
      return changedIds.has(root.ts);
    });
    const isThread = (root: SlackMessage) => {
      return root.reply_count > 0;
    };
    // Such as a deleted message whose replies were deleted too
    const emptyRoots = changedRoots.filter((root) => {
      return !isThread(root) && !isIndexable(root);
    });
    const savedIds = new Set(await this.savedThreadIds(channel));

    const readUntil = page.cursor ? page.messages.at(-1)?.ts : oldest;
    return {
      threads: await this.toThreads(
        channel,
        changedRoots
          .filter((root) => {
            return !isThread(root) && isIndexable(root);
          })
          .map((root) => {
            return [root];
          }),
      ),
      threadIds: changedRoots.filter(isThread).map((root) => {
        return root.ts;
      }),
      deletedThreadIds: [
        ...findMissing(
          savedIds,
          page.messages,
          readUntil ?? cursor?.readUntil,
          cursor?.readUntil,
        ),
        ...emptyRoots
          .map((root) => {
            return root.ts;
          })
          .filter((id) => {
            return savedIds.has(id);
          }),
      ],
      cursor: page.cursor
        ? {
            slackCursor: page.cursor,
            oldest,
            readUntil: readUntil ?? cursor?.readUntil,
            startedAt,
          }
        : undefined,
      state: { fullyReadAt: isRecent ? state.fullyReadAt : startedAt },
    };
  }

  protected async readThreads(
    channel: ChatChannel,
    threadIds: string[],
  ): Promise<ChatThread[]> {
    const threads: SlackMessage[][] = [];
    for (const id of threadIds) {
      const messages = await this.client.readThread(channel.id, id);
      if (messages.length > 0) {
        threads.push(messages);
      }
    }
    return this.toThreads(channel, threads);
  }

  private async toThreads(
    channel: ChatChannel,
    threads: SlackMessage[][],
  ): Promise<ChatThread[]> {
    if (threads.length === 0) {
      return [];
    }
    const { url, team_id: teamId } = await this.client.checkLogin();
    const people = await this.readPeople(teamId, threads.flat());
    const nameOf = (userId: string) => {
      return people.get(userId)?.name ?? userId;
    };

    return threads.map((messages) => {
      const [root] = messages;
      return {
        id: root.ts,
        url: `${url}archives/${channel.id}/p${root.ts.replace('.', '')}`,
        version: threadVersion(root),
        messages: messages.filter(isIndexable).map((message) => {
          return {
            author: authorOf(message, people),
            text: toPlainText(messageMarkup(message), nameOf),
            sentAt: new Date(Number(message.ts) * 1000).toISOString(),
          };
        }),
      };
    });
  }

  /** Everyone who wrote a message or is mentioned in one. */
  private async readPeople(
    teamId: string,
    messages: SlackMessage[],
  ): Promise<Map<string, ChatPerson>> {
    const userIds = new Set(
      messages.flatMap((message) => {
        return [message.user, ...mentionedUserIds(messageMarkup(message))];
      }),
    );
    const people = new Map<string, ChatPerson>();
    for (const userId of userIds) {
      if (userId) {
        people.set(userId, await this.client.readPerson(teamId, userId));
      }
    }
    return people;
  }
}

/** Saved threads that should be on this page of history, but aren't. */
function findMissing(
  savedIds: Set<string>,
  messages: SlackMessage[],
  from: string,
  to: string | undefined,
): string[] {
  const listed = new Set(
    messages.map((message) => {
      return message.ts;
    }),
  );
  return [...savedIds].filter((ts) => {
    const isOnPage =
      Number(ts) > Number(from) && (!to || Number(ts) < Number(to));
    return isOnPage && !listed.has(ts);
  });
}

function isIndexable(message: SlackMessage): boolean {
  return INDEXED_SUBTYPES.has(message.subtype) && messageMarkup(message) !== '';
}

function authorOf(
  message: SlackMessage,
  people: Map<string, ChatPerson>,
): ChatPerson | undefined {
  const botName = message.username || message.bot_profile?.name;
  return botName ? { name: botName } : people.get(message.user);
}

/**
 * Editing a reply doesn't change anything here, so an edited reply is only
 * picked up when the thread changes in another way. A deleted message that
 * had replies stays as a "tombstone".
 */
function threadVersion(root: SlackMessage): string {
  return [root.subtype, root.edited?.ts, root.reply_count, root.latest_reply]
    .map((part) => {
      return part ?? '';
    })
    .join('/');
}

// Slack rejects "0.000000" as oldest (invalid_ts_oldest), but takes "0"
function toTimestamp(milliseconds: number): string {
  if (milliseconds <= 0) {
    return '0';
  }
  return (milliseconds / 1000).toFixed(6);
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: SlackIntegration,
  };
};
