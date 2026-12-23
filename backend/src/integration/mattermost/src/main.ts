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
import { ApiClient, normalizeBaseUrl } from '../../_base/http';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import {
  listChangedPosts,
  listRootPosts,
  MattermostChannel,
  MattermostPost,
  PAGE_SIZE,
  postText,
  readPeople,
  readThread,
} from './mattermost-api';

/** Where a full reading of a channel is. */
interface Cursor {
  page: number;
  changedUntil: number;
}

/** The latest change that was seen, by the server's own clock. */
interface State {
  changedUntil: number;
}

/** Tasks, results and removed channels are ChatIntegration's job. */
export class MattermostIntegration extends ChatIntegration {
  private client: ApiClient;
  private serverUrl: string;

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
    const token = (stringValue(credentials.apiToken) ?? '').trim();
    this.serverUrl = normalizeBaseUrl(stringValue(credentials.serverUrl) ?? '');
    this.client = new ApiClient('Mattermost', `${this.serverUrl}/api/v4`, {
      Authorization: `Bearer ${token}`,
    });
  }

  protected async checkLogin(): Promise<void> {
    await this.client.getJson('/users/me');
  }

  protected async listChannels(
    includeDirectMessages: boolean,
  ): Promise<ChatChannel[]> {
    const channels = (
      await this.client.getJson<MattermostChannel[]>('/users/me/channels')
    ).filter((channel) => {
      return (
        !channel.delete_at &&
        (includeDirectMessages || !['D', 'G'].includes(channel.type))
      );
    });

    // A direct message is named after both people's ids
    const me = await this.client.getJson<{ id: string }>('/users/me');
    const otherId = (channel: MattermostChannel) => {
      const ids = channel.name.split('__');
      return ids.find((id) => {
        return id !== me.id;
      });
    };
    const people = await readPeople(
      this.client,
      channels
        .filter(({ type }) => {
          return type === 'D';
        })
        .map(otherId)
        .filter(Boolean),
    );
    return channels.map((channel) => {
      const isDirect = ['D', 'G'].includes(channel.type);
      return {
        id: channel.id,
        name:
          channel.type === 'D'
            ? (people.get(otherId(channel))?.name ?? 'themselves')
            : channel.display_name || channel.name,
        // Town Square is town-square in its address; either can be chosen
        ...(isDirect ? {} : { handle: channel.name }),
        isDirect,
      };
    });
  }

  protected async readChannel(
    channel: ChatChannel,
    cursor: Cursor | undefined,
    state: State | undefined,
  ): Promise<ChannelPart> {
    if (!cursor && state) {
      const posts = await listChangedPosts(
        this.client,
        channel.id,
        state.changedUntil + 1,
      );
      if (posts) {
        return this.readChanges(posts, state);
      }
    }
    return this.readPage(channel, cursor ?? { page: 0, changedUntil: 0 });
  }

  protected async readThreads(
    _channel: ChatChannel,
    threadIds: string[],
  ): Promise<ChatThread[]> {
    const postsByThread = new Map<string, MattermostPost[]>();
    for (const id of threadIds) {
      postsByThread.set(id, await readThread(this.client, id));
    }
    return this.toThreads(postsByThread);
  }

  /** Reads the threads that a list of changed posts belongs to. */
  private async readChanges(
    posts: MattermostPost[],
    state: State,
  ): Promise<ChannelPart> {
    const deletedThreadIds = posts
      .filter((post) => {
        return !post.root_id && !post.original_id && post.delete_at > 0;
      })
      .map((post) => {
        return post.id;
      });
    const changedIds = new Set(
      posts.map((post) => {
        return post.root_id || post.original_id || post.id;
      }),
    );
    deletedThreadIds.forEach((id) => {
      changedIds.delete(id);
    });
    return {
      threads: await this.readThreads(null, [...changedIds]),
      deletedThreadIds,
      state: { changedUntil: latestChange(posts, state.changedUntil) },
    };
  }

  /** Reads one page of a whole channel. */
  private async readPage(
    channel: ChatChannel,
    { page, changedUntil }: Cursor,
  ): Promise<ChannelPart> {
    const posts = await listRootPosts(this.client, channel.id, page);
    const changedIds = await this.changedThreadIds(
      channel,
      posts.map((post) => {
        return { id: post.id, version: threadVersion(post) };
      }),
    );
    const postsByThread = new Map<string, MattermostPost[]>();
    for (const post of posts) {
      const hasText = post.reply_count > 0 || !isSystemPost(post);
      if (hasText && changedIds.has(post.id)) {
        postsByThread.set(
          post.id,
          post.reply_count > 0
            ? await readThread(this.client, post.id)
            : [post],
        );
      }
    }

    // Kept from the first page on, so a change made meanwhile isn't missed
    const seenUntil =
      page === 0 ? latestChange(posts, changedUntil) : changedUntil;
    return {
      threads: await this.toThreads(postsByThread),
      cursor:
        posts.length === PAGE_SIZE
          ? { page: page + 1, changedUntil: seenUntil }
          : undefined,
      state: { changedUntil: seenUntil },
    };
  }

  private async toThreads(
    postsByThread: Map<string, MattermostPost[]>,
  ): Promise<ChatThread[]> {
    const people = await readPeople(
      this.client,
      [...postsByThread.values()].flat().map((post) => {
        return post.user_id;
      }),
    );
    return [...postsByThread].map(([id, posts]) => {
      const root = posts.find((post) => {
        return post.id === id;
      });
      return {
        id,
        // Opens the message in whichever team it's in
        url: `${this.serverUrl}/_redirect/pl/${id}`,
        version: threadVersion(root),
        messages: posts
          .filter((post) => {
            // A type means Mattermost wrote it, such as "ada joined"
            return !post.delete_at && !isSystemPost(post) && postText(post);
          })
          .map((post) => {
            return {
              author: authorOf(post, people),
              text: postText(post),
              sentAt: new Date(post.create_at).toISOString(),
            };
          }),
      };
    });
  }
}

function isSystemPost(post: MattermostPost): boolean {
  return post.type.startsWith('system_');
}

function authorOf(
  post: MattermostPost,
  people: Map<string, ChatPerson>,
): ChatPerson | undefined {
  // Webhooks post in the name of whoever made them, with a name of their own
  const webhookName = post.props?.override_username;
  return webhookName ? { name: webhookName } : people.get(post.user_id);
}

function threadVersion(root: MattermostPost): string {
  return String(root.update_at);
}

function latestChange(posts: MattermostPost[], minimum: number): number {
  return posts.reduce((latest, post) => {
    return Math.max(latest, post.update_at, post.delete_at);
  }, minimum);
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: MattermostIntegration,
  };
};
