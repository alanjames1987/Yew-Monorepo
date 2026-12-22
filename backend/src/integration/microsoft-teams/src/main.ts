import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
} from '../../_base/main';
import {
  ChannelPart,
  ChatChannel,
  ChatIntegration,
  ChatMessage,
  ChatThread,
} from '../../_base/chat';
import {
  authorizationUrl,
  exchangeCode,
  OAuthClient,
  tokenCredentials,
} from '../../_base/oauth';
import { GRAPH_URL, GraphPage, microsoftProvider } from '../../_base/microsoft';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { htmlToText } from '../../../common/html-text/html-to-text';

const TEAMS = microsoftProvider('Microsoft Teams', [
  'Team.ReadBasic.All',
  'Channel.ReadBasic.All',
  'ChannelMessage.Read.All',
  'Chat.Read',
]);
const PAGE_SIZE = 50;
// Separates a team's id from its channel's in a ChatChannel id
const CHANNEL_SEPARATOR = '|';
const CHAT = 'chat';
// Every thread is listed again this often, to find the deleted ones
const FULL_LIST_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
// Changes this long before the last sync are read again, in case clocks differ
const CLOCK_MARGIN_MS = 5 * 60 * 1000;

interface GraphMessage {
  id: string;
  messageType: string;
  createdDateTime: string;
  lastModifiedDateTime?: string | null;
  deletedDateTime?: string | null;
  webUrl?: string | null;
  from?: { user?: { displayName?: string | null } | null } | null;
  body?: { contentType: 'html' | 'text'; content: string };
  replies?: GraphMessage[];
}

interface Cursor {
  next: string;
  // Thread ids seen on the parts before, to find the deleted ones
  seen: string[];
  // A chat's oldest day on the part before, which may go on in this one
  carry?: GraphMessage[];
  startedAt?: string; // When this listing began
}

/** Kept per channel and chat between syncs. */
interface ChannelState {
  readAt: string; // When the last sync began reading
  listedAt?: string; // When every thread was last listed
}

/**
 * Channel conversations are threads: a post and its replies. A chat has no
 * threads, so each day of it is one, rather than each message a result.
 * Every thread is listed once a week, which finds deleted ones. In between,
 * a channel is read until a thread that hasn't changed (Graph lists them by
 * their latest change), and a chat only on the days that have changes.
 */
export class MicrosoftTeamsIntegration extends ChatIntegration {
  private client: OAuthClient;
  private myId?: string;

  static generateAuthorizationUrl(
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ): string {
    return authorizationUrl(TEAMS, redirectUri, state, integrationConfig);
  }

  static exchangeCodeForTokens(
    code: string,
    redirectUri: string,
    integrationConfig?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return exchangeCode(TEAMS, code, redirectUri, integrationConfig);
  }

  static validateTokens(
    tokens: Record<string, unknown>,
  ): IntegrationCredentials {
    return tokenCredentials(tokens);
  }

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
      // Signing in with Microsoft leaves no form for these, so chats are in
      { includeDirectMessages: 'true', ...credentials },
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      integrationManifest ?? (manifest as IntegrationManifest),
      knownExternalIdsReader,
    );
    this.client = new OAuthClient(
      TEAMS,
      credentials,
      credentialService,
      userIntegrationId,
    );
  }

  protected async checkLogin(): Promise<void> {
    await this.me();
  }

  protected async listChannels(
    includeDirectMessages: boolean,
  ): Promise<ChatChannel[]> {
    const channels: ChatChannel[] = [];
    const teams = await this.listAll<{ id: string; displayName: string }>(
      `${GRAPH_URL}/me/joinedTeams`,
    );
    for (const team of teams) {
      const teamChannels = await this.listAll<{
        id: string;
        displayName: string;
      }>(`${GRAPH_URL}/teams/${team.id}/channels`);
      channels.push(
        ...teamChannels.map((channel) => {
          return {
            id: [team.id, channel.id].join(CHANNEL_SEPARATOR),
            name: `${team.displayName} / ${channel.displayName}`,
            isDirect: false,
          };
        }),
      );
    }
    if (!includeDirectMessages) {
      return channels;
    }

    const myId = await this.me();
    const chats = await this.listAll<{
      id: string;
      topic?: string | null;
      members?: { userId?: string; displayName?: string | null }[];
    }>(`${GRAPH_URL}/me/chats?$expand=members&$top=${PAGE_SIZE}`);
    return [
      ...channels,
      ...chats.map((chat) => {
        const others = (chat.members ?? [])
          .filter((member) => {
            return member.userId !== myId && member.displayName;
          })
          .map((member) => {
            return member.displayName;
          });
        return {
          id: [CHAT, chat.id].join(CHANNEL_SEPARATOR),
          name: chat.topic || others.join(', ') || 'yourself',
          isDirect: true,
        };
      }),
    ];
  }

  protected async readChannel(
    channel: ChatChannel,
    cursor: Cursor | undefined,
    state: ChannelState | undefined,
  ): Promise<ChannelPart> {
    const now = Date.now();
    const startedAt = cursor?.startedAt ?? new Date(now).toISOString();
    const isRecent =
      !cursor &&
      state?.readAt &&
      state.listedAt &&
      now - Date.parse(state.listedAt) < FULL_LIST_INTERVAL_MS;
    if (isRecent) {
      return this.readChanges(channel, state, startedAt);
    }
    return this.readWhole(channel, cursor, startedAt);
  }

  /** Every thread, a page a part, and the saved ones that are gone. */
  private async readWhole(
    channel: ChatChannel,
    cursor: Cursor | undefined,
    startedAt: string,
  ): Promise<ChannelPart> {
    const [owner, id] = channel.id.split(CHANNEL_SEPARATOR);
    const firstPage =
      owner === CHAT
        ? `${GRAPH_URL}/chats/${id}/messages?$top=${PAGE_SIZE}&$orderby=createdDateTime desc`
        : `${GRAPH_URL}/teams/${owner}/channels/${id}/messages?$top=${PAGE_SIZE}&$expand=replies`;
    const page = await this.client.getJson<GraphPage<GraphMessage>>(
      cursor?.next ?? firstPage,
    );
    const next = page['@odata.nextLink'];

    let threads: ChatThread[];
    let carry: GraphMessage[] | undefined;
    if (owner === CHAT) {
      const days = groupByDay([...(cursor?.carry ?? []), ...page.value]);
      // Newest first, so the last day may go on in the next page
      if (next && days.length > 0) {
        carry = days.pop().messages;
      }
      threads = days
        .map(({ day, messages }) => {
          return toThread(
            day,
            `https://teams.microsoft.com/l/chat/${encodeURIComponent(id)}/conversations`,
            messages,
          );
        })
        .filter((thread) => {
          return thread.messages.length > 0;
        });
    } else {
      threads = page.value
        .filter((root) => {
          return root.messageType === 'message';
        })
        .map((root) => {
          return toThread(root.id, root.webUrl ?? '', [
            root,
            ...(root.replies ?? []),
          ]);
        })
        .filter((thread) => {
          return thread.messages.length > 0;
        });
    }

    const changedIds = await this.changedThreadIds(channel, threads);
    const seen = [
      ...(cursor?.seen ?? []),
      ...threads.map((thread) => {
        return thread.id;
      }),
    ];
    const changedThreads = threads.filter((thread) => {
      return changedIds.has(thread.id);
    });
    if (next) {
      return {
        threads: changedThreads,
        cursor: { next, seen, carry, startedAt } satisfies Cursor,
      };
    }
    const seenIds = new Set(seen);
    return {
      threads: changedThreads,
      deletedThreadIds: (await this.savedThreadIds(channel)).filter(
        (threadId) => {
          return !seenIds.has(threadId);
        },
      ),
      state: { readAt: startedAt, listedAt: startedAt } satisfies ChannelState,
    };
  }

  /**
   * Only the threads changed since the last sync. One left with no
   * messages, because they were deleted, is removed.
   */
  private async readChanges(
    channel: ChatChannel,
    state: ChannelState,
    startedAt: string,
  ): Promise<ChannelPart> {
    const [owner, id] = channel.id.split(CHANNEL_SEPARATOR);
    const since = new Date(
      Date.parse(state.readAt) - CLOCK_MARGIN_MS,
    ).toISOString();

    const threads: ChatThread[] = [];
    if (owner === CHAT) {
      const changed = await this.listAll<GraphMessage>(
        `${GRAPH_URL}/chats/${id}/messages?$top=${PAGE_SIZE}&$orderby=lastModifiedDateTime desc&$filter=lastModifiedDateTime gt ${since}`,
      );
      const days = new Set(
        changed.map((message) => {
          return message.createdDateTime.slice(0, 10);
        }),
      );
      for (const day of days) {
        threads.push(
          toThread(
            day,
            `https://teams.microsoft.com/l/chat/${encodeURIComponent(id)}/conversations`,
            await this.chatDay(id, day),
          ),
        );
      }
    } else {
      // Newest change first, so the first unchanged thread ends the changes
      let link: string | undefined =
        `${GRAPH_URL}/teams/${owner}/channels/${id}/messages?$top=${PAGE_SIZE}&$expand=replies`;
      while (link) {
        const page: GraphPage<GraphMessage> =
          await this.client.getJson<GraphPage<GraphMessage>>(link);
        link = page['@odata.nextLink'];
        for (const root of page.value) {
          if (lastChangeOf([root, ...(root.replies ?? [])]) <= since) {
            link = undefined;
            break;
          }
          if (root.messageType === 'message') {
            threads.push(
              toThread(root.id, root.webUrl ?? '', [
                root,
                ...(root.replies ?? []),
              ]),
            );
          }
        }
      }
    }

    const changedIds = await this.changedThreadIds(channel, threads);
    const savedIds = new Set(await this.savedThreadIds(channel));
    return {
      threads: threads.filter((thread) => {
        // An emptied thread that was never saved has nothing to remove
        return (
          changedIds.has(thread.id) &&
          (thread.messages.length > 0 || savedIds.has(thread.id))
        );
      }),
      state: {
        readAt: startedAt,
        listedAt: state.listedAt,
      } satisfies ChannelState,
    };
  }

  /** A chat's messages sent on one day (UTC). */
  private async chatDay(chatId: string, day: string): Promise<GraphMessage[]> {
    const start = `${day}T00:00:00.000Z`;
    const end = new Date(Date.parse(start) + 24 * 60 * 60 * 1000).toISOString();
    const messages: GraphMessage[] = [];
    let link: string | undefined =
      `${GRAPH_URL}/chats/${chatId}/messages?$top=${PAGE_SIZE}&$orderby=createdDateTime desc&$filter=createdDateTime lt ${end}`;
    while (link) {
      const page: GraphPage<GraphMessage> =
        await this.client.getJson<GraphPage<GraphMessage>>(link);
      link = page['@odata.nextLink'];
      for (const message of page.value) {
        if (message.createdDateTime < start) {
          link = undefined;
          break;
        }
        messages.push(message);
      }
    }
    return messages;
  }

  /** Every thread is read whole with its channel, so this has none to do. */
  protected readThreads(): Promise<ChatThread[]> {
    return Promise.resolve([]);
  }

  private async me(): Promise<string> {
    if (!this.myId) {
      const me = await this.client.getJson<{ id: string }>(`${GRAPH_URL}/me`);
      this.myId = me.id;
    }
    return this.myId;
  }

  private async listAll<T>(url: string): Promise<T[]> {
    const items: T[] = [];
    let link: string | undefined = url;
    while (link) {
      const page: GraphPage<T> = await this.client.getJson<GraphPage<T>>(link);
      items.push(...page.value);
      link = page['@odata.nextLink'];
    }
    return items;
  }
}

/** A thread of the messages still there, oldest first. */
function toThread(
  id: string,
  url: string,
  messages: GraphMessage[],
): ChatThread {
  const kept = messages
    .filter((message) => {
      return message.messageType === 'message' && !message.deletedDateTime;
    })
    .map((message) => {
      return { message, text: textOf(message) };
    })
    .filter(({ text }) => {
      return text;
    })
    .sort((a, b) => {
      return a.message.createdDateTime.localeCompare(b.message.createdDateTime);
    });
  const lastChange = messages
    .map((message) => {
      return message.lastModifiedDateTime ?? message.createdDateTime;
    })
    .sort()
    .at(-1);
  return {
    id,
    url,
    version: `${kept.length}|${lastChange}`,
    messages: kept.map(({ message, text }): ChatMessage => {
      const name = message.from?.user?.displayName;
      return {
        author: name ? { name } : null,
        text,
        sentAt: message.createdDateTime,
      };
    }),
  };
}

/** When any of these messages last changed, as an ISO time. */
function lastChangeOf(messages: GraphMessage[]): string {
  return (
    messages
      .map((message) => {
        return new Date(
          message.lastModifiedDateTime ?? message.createdDateTime,
        ).toISOString();
      })
      .sort()
      .at(-1) ?? ''
  );
}

function textOf(message: GraphMessage): string {
  const body = message.body ?? { contentType: 'text', content: '' };
  return (
    body.contentType === 'html' ? htmlToText(body.content) : body.content
  ).trim();
}

function groupByDay(
  messages: GraphMessage[],
): { day: string; messages: GraphMessage[] }[] {
  const days = new Map<string, GraphMessage[]>();
  for (const message of messages) {
    const day = message.createdDateTime.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), message]);
  }
  return [...days].map(([day, dayMessages]) => {
    return { day, messages: dayMessages };
  });
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: MicrosoftTeamsIntegration,
  };
};
