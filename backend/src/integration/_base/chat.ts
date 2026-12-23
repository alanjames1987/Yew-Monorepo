import type { IntegrationManifest } from '../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../common/file-text/extract-file-text';
import { chatLogs } from './chat.log';
import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  ContentExistenceChecker,
  contentStateMetadata,
  ContentStateReader,
  CredentialRefresher,
  Identity,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  reservedCredential,
} from './main';

// Reading a thread can take a request each, and these services limit them
const THREADS_PER_TASK = 20;

export interface ChatChannel {
  id: string;
  name: string; // For a direct message, the names of the other people
  // Another name the Channels setting may use, such as Mattermost's
  // town-square for Town Square: the name in the channel's address
  handle?: string;
  isDirect: boolean;
}

export interface ChatPerson {
  name: string;
  username?: string | null;
  email?: string | null;
}

export interface ChatMessage {
  author?: ChatPerson | null;
  text: string;
  sentAt: string;
}

/** A message with its replies, or a message nobody replied to. */
export interface ChatThread {
  id: string;
  url: string;
  // Changes when a message is added, edited or deleted
  version: string;
  messages: ChatMessage[]; // Oldest first. None when all were deleted.
}

/** What reading a part of a channel found. */
export interface ChannelPart {
  threads?: ChatThread[];
  // Threads to read in tasks of their own, with readThreads()
  threadIds?: string[];
  deletedThreadIds?: string[];
  // Set when there's more to read, and handed to the next readChannel()
  cursor?: unknown;
  // Kept until the next sync. Only used without a cursor.
  state?: unknown;
}

export type ChatTaskType = 'start' | 'readChannel' | 'readThreads';

export interface ChatTaskPayload {
  channel?: ChatChannel;
  cursor?: unknown;
  threadIds?: string[];
}

export class ChatTask extends BaseTask<ChatTaskPayload> {
  type: ChatTaskType;

  constructor(type: ChatTaskType, payload: ChatTaskPayload = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class ChatTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: ChatTask[];
  syncState?: Record<string, unknown>;

  constructor(config: Partial<ChatTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export interface ChatRawThread {
  channel: ChatChannel;
  thread: ChatThread;
}

/**
 * An integration for chat with channels and threads (Mattermost, Slack). One
 * thread is one result, so a reply is found together with its question.
 *
 * Reads the settings `channels` (names or ids, all when empty) and
 * `includeDirectMessages`. The external id is
 * `<domain>:<channelId>:<threadId>`.
 */
export abstract class ChatIntegration extends BaseIntegration {
  private readonly domain: string;
  private readonly syncState: Record<string, unknown>;
  private readonly chosenChannels: string[];
  private readonly includeDirectMessages: boolean;

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    manifest?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      manifest,
      knownExternalIdsReader,
    );
    this.domain = manifest?.domain;
    this.syncState = reservedCredential(credentials, '__syncState');
    this.chosenChannels = String(credentials.channels ?? '')
      .split(',')
      .map(normalizeChannelName)
      .filter(Boolean);
    this.includeDirectMessages =
      String(credentials.includeDirectMessages) === 'true';
  }

  /** The channels the user is in, with direct messages when asked for. */
  protected abstract listChannels(
    includeDirectMessages: boolean,
  ): Promise<ChatChannel[]>;

  /**
   * Reads a channel's new and changed threads, one part per call.
   *
   * @param cursor - From the part before this one. Not set for the first.
   * @param state - From the last sync. Not set to read the whole channel.
   */
  protected abstract readChannel(
    channel: ChatChannel,
    cursor: unknown,
    state: unknown,
  ): Promise<ChannelPart>;

  /** Reads threads that readChannel() returned as `threadIds`. */
  protected abstract readThreads(
    channel: ChatChannel,
    threadIds: string[],
  ): Promise<ChatThread[]>;

  /** Whether the login works, without reading any messages. */
  protected abstract checkLogin(): Promise<void>;

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.checkLogin();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        chatLogs.authenticationValidationFailed.replace({ error: message }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: ChatTask): Promise<ChatTaskResult> {
    this.logger?.logWithContext(
      chatLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    const { channel, cursor, threadIds } = task.payload;
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'readChannel') {
      return this.handleReadChannel(channel, cursor);
    }
    if (task.type === 'readThreads') {
      const threads = await this.readThreads(channel, threadIds);
      return new ChatTaskResult({ output: this.toOutput(channel, threads) });
    }
    this.logger?.warnWithContext(
      chatLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new ChatTaskResult();
  }

  public toContent(raw: ChatRawThread): BaseContent {
    const { channel, thread } = raw;
    const [first, ...replies] = thread.messages;
    const text = [
      first.text,
      ...replies.map((reply) => {
        return `${reply.author?.name ?? 'Unknown'}: ${reply.text}`;
      }),
    ].join('\n\n');

    const author = first.author?.name ?? 'Unknown';
    return {
      title: `${author} ${channel.isDirect ? 'with' : 'in'} ${channel.name}`,
      body: text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: thread.url,
      metadata: {
        channelId: channel.id,
        channelName: channel.name,
        isDirect: channel.isDirect,
        author,
        sentDate: first.sentAt,
        replyCount: replies.length,
        version: thread.version,
      },
      identities: toIdentities(thread.messages),
    };
  }

  /** Which of these threads are new, or changed since they were saved. */
  protected async changedThreadIds(
    channel: ChatChannel,
    versions: Pick<ChatThread, 'id' | 'version'>[],
  ): Promise<Set<string>> {
    const savedStates = await this.getContentState(
      versions.map(({ id }) => {
        return this.externalId(channel, id);
      }),
    );
    const changed = versions.filter(({ id, version }) => {
      const saved = savedStates.get(this.externalId(channel, id));
      return (
        !saved ||
        this.forceRefetch ||
        contentStateMetadata(saved).version !== version
      );
    });
    return new Set(
      changed.map(({ id }) => {
        return id;
      }),
    );
  }

  /** The ids of the threads already saved from this channel. */
  protected async savedThreadIds(channel: ChatChannel): Promise<string[]> {
    const prefix = this.externalId(channel, '');
    const ids = await this.getKnownExternalIds(prefix);
    return [...ids].map((id) => {
      return id.slice(prefix.length);
    });
  }

  private async start(): Promise<ChatTaskResult> {
    const channels = (
      await this.listChannels(this.includeDirectMessages)
    ).filter((channel) => {
      return (
        channel.isDirect ||
        this.chosenChannels.length === 0 ||
        [channel.id, channel.name, channel.handle ?? '']
          .map(normalizeChannelName)
          .some((name) => {
            return this.chosenChannels.includes(name);
          })
      );
    });

    // Channels the user left, or that are no longer chosen
    const channelIds = new Set(
      channels.map((channel) => {
        return channel.id;
      }),
    );
    const output: BaseTaskOutput[] = [];
    const syncState: Record<string, null> = {};
    for (const [key, state] of Object.entries(this.syncState)) {
      const id = key.replace(/^channel:/, '');
      if (state && id !== key && !channelIds.has(id)) {
        const channel = { id, name: '', isDirect: false };
        output.push(
          ...this.deletions(channel, await this.savedThreadIds(channel)),
        );
        syncState[key] = null;
      }
    }

    return new ChatTaskResult({
      output,
      syncState,
      tasks: channels.map((channel) => {
        return new ChatTask('readChannel', { channel });
      }),
    });
  }

  private async handleReadChannel(
    channel: ChatChannel,
    cursor: unknown,
  ): Promise<ChatTaskResult> {
    const key = `channel:${channel.id}`;
    const part = await this.readChannel(
      channel,
      cursor,
      this.forceRefetch ? undefined : (this.syncState[key] ?? undefined),
    );
    const { threads = [], threadIds = [], deletedThreadIds = [] } = part;
    this.logger?.logWithContext(
      chatLogs.channelRead.replace({
        channelId: channel.id,
        threadCount: threads.length,
        pendingCount: threadIds.length,
        deletedCount: deletedThreadIds.length,
      }),
      this.logContext('handleReadChannel'),
    );

    const tasks: ChatTask[] = [];
    for (let start = 0; start < threadIds.length; start += THREADS_PER_TASK) {
      tasks.push(
        new ChatTask('readThreads', {
          channel,
          threadIds: threadIds.slice(start, start + THREADS_PER_TASK),
        }),
      );
    }
    if (part.cursor) {
      tasks.push(new ChatTask('readChannel', { channel, cursor: part.cursor }));
    }
    return new ChatTaskResult({
      output: [
        ...this.toOutput(channel, threads),
        ...this.deletions(channel, deletedThreadIds),
      ],
      tasks,
      syncState: part.cursor ? undefined : { [key]: part.state },
    });
  }

  private toOutput(
    channel: ChatChannel,
    threads: ChatThread[],
  ): BaseTaskOutput[] {
    return threads.flatMap((thread) => {
      if (thread.messages.length === 0) {
        return this.deletions(channel, [thread.id]);
      }
      const content = this.toContent({ channel, thread });
      return new BaseTaskOutput({
        code: 200,
        id: this.externalId(channel, thread.id),
        // The day someone last wrote something
        timestamp: new Date(thread.messages.at(-1).sentAt),
        content,
        searchableText: this.toSearchableText(content),
      });
    });
  }

  private deletions(channel: ChatChannel, ids: string[]): BaseTaskOutput[] {
    return ids.map((id) => {
      return new BaseTaskOutput({
        code: 200,
        id: this.externalId(channel, id),
        deleted: true,
      });
    });
  }

  private externalId(channel: ChatChannel, threadId: string): string {
    return `${this.domain}:${channel.id}:${threadId}`;
  }

  private logContext(method: string) {
    return {
      module: this.constructor.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function normalizeChannelName(name: string): string {
  return name.trim().replace(/^[#~]/, '').toLowerCase();
}

/** Who started the thread as sender, everyone who replied as participant. */
function toIdentities(messages: ChatMessage[]): Identity[] {
  const identities = new Map<string, Identity>();
  messages.forEach(({ author }, index) => {
    const role = index === 0 ? 'sender' : 'participant';
    [author?.email, author?.name, author?.username]
      .filter(Boolean)
      .forEach((name) => {
        const value = name.toLowerCase();
        identities.set(`${role}:${value}`, { value, role });
      });
  });
  return [...identities.values()];
}
