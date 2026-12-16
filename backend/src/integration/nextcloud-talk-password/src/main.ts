import manifest from '../manifest.json';
import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
  contentStateMetadata,
  ContentExistenceChecker,
  ContentStateReader,
  Identity,
  KnownExternalIdsReader,
  asTaskError,
  TaskError,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  reservedCredential,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import type { LogMessage } from '../../../common/logger/create-logs.helper';
import { nextcloudTalkLogs } from './nextcloud-talk.log';

// =============================================================================
// Type Definitions
// =============================================================================

/**
 * Flow: start -> syncRoom (one per conversation with new activity, chained
 * while a conversation has more to read).
 *
 * start lists the conversations and compares each one's lastActivity and last
 * message id with what was saved after its last sync, so a quiet conversation
 * costs one shared API call. syncRoom reads messages after the last id it
 * saved, oldest first: the first sync starts at 0 and so backfills the whole
 * history, and later syncs read only what's new. Talk announces edits and
 * deletes as new system messages pointing at the original, so reading
 * forward also catches those.
 */
export type NextcloudTalkTaskType = 'start' | 'syncRoom';

// Talk caps one chat request at 200 messages
const PAGE_SIZE = 200;
// Pages read by one syncRoom task before it hands the rest to a follow-up
// task, so a conversation with years of history is saved in steps
const MAX_PAGES_PER_TASK = 10;
// While a conversation is being read in steps, start leaves it alone for
// this long; after that a stalled chain is picked up from the last saved id
const CONTINUATION_GRACE_MS = 15 * 60 * 1000;

const EXTERNAL_ID_PREFIX = 'nextcloud-talk:';

const ROOM_TYPE_ONE_TO_ONE = 1;
const ROOM_TYPE_CHANGELOG = 4;
const ROOM_TYPE_ONE_TO_ONE_FORMER = 5;
const ROOM_TYPE_NOTE_TO_SELF = 6;

// Message types that carry text someone wrote. File shares arrive as
// `comment` with a {file} placeholder or the caption; polls, locations and
// deck cards as `object_shared`. Voice messages, call recordings, reactions,
// commands and system messages are not indexed.
const INDEXED_MESSAGE_TYPES = new Set([
  'comment',
  'object_shared',
  'private_reply',
]);

export class NextcloudTalkTaskPayload {
  token?: string;
  roomName?: string;
  roomType?: number;
  roomActivity?: number | null;
  // Read messages after this id instead of the saved one: 0 for a forced
  // re-read, or where the previous step of a chain stopped
  afterId?: number;

  constructor(config: Partial<NextcloudTalkTaskPayload> = {}) {
    this.token = config.token;
    this.roomName = config.roomName;
    this.roomType = config.roomType;
    this.roomActivity = config.roomActivity ?? null;
    if (config.afterId !== undefined) {
      this.afterId = config.afterId;
    }
  }
}

export class NextcloudTalkTask extends BaseTask {
  type: NextcloudTalkTaskType;
  payload: NextcloudTalkTaskPayload;

  constructor(type: NextcloudTalkTaskType, payload: NextcloudTalkTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

/**
 * A conversation as Talk's room API returns it: only the fields this
 * integration reads.
 */
export interface TalkRoom {
  token: string;
  name?: string;
  displayName?: string;
  type: number;
  lastActivity?: number | null;
  // Talk sends [] when the conversation has no messages; only id is read
  lastMessage?: Partial<TalkMessage> | [];
}

/** A chat message as Talk returns it: only the fields this reads. */
export interface TalkMessage {
  id: number | string;
  token: string;
  message?: string;
  messageType?: string;
  // Talk sends [] when there are none
  messageParameters?: Record<string, TalkMessageParameter> | [];
  actorType?: string;
  actorId?: string;
  actorDisplayName?: string;
  deleted?: boolean;
  expirationTimestamp?: number;
  timestamp?: number;
  parent?: TalkMessage;
  threadId?: number | null;
  lastEditTimestamp?: number | null;
  // Set on system messages, e.g. "message_edited", "history_cleared"
  systemMessage?: string;
}

/** A {placeholder} in a message: a mention, file or shared object. */
export interface TalkMessageParameter {
  type?: string;
  id?: string;
  name?: string;
}

export interface NextcloudTalkReplyTo {
  id: number;
  author: string;
  text: string;
}

/** One chat message with what toContent needs to place it. */
export interface NextcloudTalkRawMessage {
  message: TalkMessage;
  serverUrl: string;
  roomName: string;
  roomType: number;
  // The message this one replies to. Undefined means "read it from
  // message.parent"; null means it replies to nothing (or to a deleted one).
  replyTo?: NextcloudTalkReplyTo | null;
}

export class NextcloudTalkTaskOutput extends BaseTaskOutput {
  code: number;
  id: string;
  content: BaseContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    content?: BaseContent;
    timestamp?: Date | null;
    searchableText?: string;
    deleted?: boolean;
  }) {
    super(config);
    this.code = config.code;
    this.id = config.id;
    this.content = config.content || {
      title: '',
      body: '',
      source: '',
      metadata: {},
      identities: [],
    };
    this.timestamp = config.timestamp ?? null;
    this.searchableText = config.searchableText || '';
  }
}

export class NextcloudTalkTaskResult extends BaseTaskResult {
  output: NextcloudTalkTaskOutput[];
  tasks?: NextcloudTalkTask[];

  constructor(config?: Partial<NextcloudTalkTaskResult>) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
    if (config?.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export class NextcloudTalkAuthCredentials extends BaseAuthCredentials {
  serverUrl: string;
  username: string;
  appPassword: string;
  conversations: string;

  constructor(credentials: Partial<NextcloudTalkAuthCredentials>) {
    super();
    this.serverUrl = credentials?.serverUrl || '';
    this.username = credentials?.username || '';
    this.appPassword = credentials?.appPassword || '';
    this.conversations = credentials?.conversations || '';
  }
}

// What sync_state keeps per conversation, under the key `room:<token>`
interface RoomSyncState {
  // The id of the last message read; the next sync reads after it
  lastId: number;
  // The conversation's lastActivity when it was queued
  activity: number | null;
  // Set while the conversation is being read in steps (ISO time)
  continuingAt?: string | null;
}

// =============================================================================
// Helpers
// =============================================================================

/** The external id of a message: its conversation first, so they share a prefix. */
export function messageExternalId(token: string, messageId: number): string {
  return `${EXTERNAL_ID_PREFIX}${token}:${messageId}`;
}

/** "https://cloud.example.com/" or ".../index.php" become the bare base URL. */
export function normalizeServerUrl(value: string): string {
  let url = String(value || '').trim();
  if (url && !/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  return url.replace(/\/+$/, '').replace(/\/index\.php$/i, '');
}

/**
 * The user's Conversations field split into lowercase entries. A conversation
 * link (".../call/<token>") becomes its token.
 */
export function parseConversationFilter(value: string): string[] {
  return String(value || '')
    .split(',')
    .map((entry) => {
      const trimmed = entry.trim();
      const link = trimmed.match(/\/call\/([A-Za-z0-9]+)/);
      return (link ? link[1] : trimmed).toLowerCase();
    })
    .filter(Boolean);
}

/** Whether a conversation is one the user listed: by token or name. */
export function roomMatches(room: TalkRoom, filter: string[]): boolean {
  if (filter.length === 0) {
    return true;
  }
  const keys = [room.token, room.name, room.displayName]
    .filter(Boolean)
    .map((value: string) => String(value).toLowerCase());
  return filter.some((entry) => keys.includes(entry));
}

/**
 * A message's text with its {placeholders} filled in from messageParameters:
 * mentions become "@Name", files and shared objects their name.
 */
export function renderMessage(
  message: Pick<TalkMessage, 'message' | 'messageParameters'> | undefined,
): string {
  const text = String(message?.message || '');
  const parameters = message?.messageParameters || {};
  return text
    .replace(/\{([a-z0-9-]+)\}/gi, (placeholder, key) => {
      const parameter = Array.isArray(parameters) ? undefined : parameters[key];
      if (!parameter) {
        return placeholder;
      }
      const name = String(parameter.name || parameter.id || '');
      if (key.startsWith('mention-')) {
        return `@${name}`;
      }
      return name;
    })
    .trim();
}

function isIndexable(message: TalkMessage | undefined): boolean {
  return (
    Boolean(message) &&
    !message.deleted &&
    INDEXED_MESSAGE_TYPES.has(message.messageType) &&
    // Expiring messages are meant to disappear; don't keep a copy
    !(Number(message.expirationTimestamp) > 0) &&
    renderMessage(message) !== ''
  );
}

function toReplyTo(
  parent: TalkMessage | undefined,
): NextcloudTalkReplyTo | null {
  if (!parent || parent.deleted || !parent.id) {
    return null;
  }
  const text = renderMessage(parent);
  if (!text) {
    return null;
  }
  return {
    id: Number(parent.id),
    author: String(parent.actorDisplayName || parent.actorId || ''),
    text,
  };
}

function lastMessageId(room: TalkRoom | undefined): number {
  const last = room?.lastMessage;
  return last && !Array.isArray(last) ? Number(last.id) || 0 : 0;
}

// =============================================================================
// Integration Implementation
// =============================================================================

export class NextcloudTalkIntegration extends BaseIntegration {
  private serverUrl: string;
  private username: string;
  private appPassword: string;
  private conversationFilter: string[];
  private syncState: Record<string, RoomSyncState | undefined>;

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    manifestOverride?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      manifestOverride || (manifest as IntegrationManifest),
      knownExternalIdsReader,
    );

    this.serverUrl = normalizeServerUrl(String(credentials?.serverUrl || ''));
    this.username = String(credentials?.username || '').trim();
    this.appPassword = String(credentials?.appPassword || '').trim();
    this.conversationFilter = parseConversationFilter(
      String(credentials?.conversations || ''),
    );
    // This integration's own sync state, as it saved it
    this.syncState = reservedCredential(credentials, '__syncState') as Record<
      string,
      RoomSyncState | undefined
    >;
  }

  /**
   * Signs in and lists the conversations, so a wrong address, password, or
   * a server without Talk fails when the integration is saved.
   */
  public async validateAuthentication(): Promise<boolean> {
    try {
      const user = await this.ocs('/ocs/v2.php/cloud/user', {});
      await this.ocs('/ocs/v2.php/apps/spreed/api/v4/room', {
        noStatusUpdate: '1',
        includeLastMessage: '0',
      });
      this.log(
        'validateAuthentication',
        nextcloudTalkLogs.authenticationValidated,
        {
          username:
            (user?.data as { id?: string } | undefined)?.id || this.username,
        },
      );
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (this.logger) {
        this.logger.errorWithContext(
          nextcloudTalkLogs.authenticationValidationFailed.replace({
            error: message,
          }),
          error instanceof Error ? error.stack || '' : message,
          {
            module: 'NextcloudTalkIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return false;
    }
  }

  public async runTask(
    task: NextcloudTalkTask,
  ): Promise<NextcloudTalkTaskResult> {
    this.log('runTask', nextcloudTalkLogs.runTaskReceived, {
      taskType: task.type,
    });

    if (task.type === 'start') {
      return await this.handleStart();
    } else if (task.type === 'syncRoom') {
      return await this.handleSyncRoom(task);
    }

    if (this.logger) {
      this.logger.warnWithContext(
        nextcloudTalkLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'NextcloudTalkIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        },
      );
    }
    return new NextcloudTalkTaskResult();
  }

  /**
   * Lists the conversations to index and queues a syncRoom for each one with
   * new activity. Messages of conversations that are no longer indexed (left,
   * deleted, or taken out of the Conversations field) are removed here.
   */
  private async handleStart(): Promise<NextcloudTalkTaskResult> {
    const response = await this.ocs('/ocs/v2.php/apps/spreed/api/v4/room', {
      noStatusUpdate: '1',
      includeLastMessage: '1',
    });
    const rooms: TalkRoom[] = Array.isArray(response?.data)
      ? response.data
      : [];
    const indexed = rooms.filter(
      (room) =>
        room?.token &&
        room.type !== ROOM_TYPE_CHANGELOG &&
        roomMatches(room, this.conversationFilter),
    );
    const indexedTokens = new Set(indexed.map((room) => room.token));

    const tasks: NextcloudTalkTask[] = [];
    for (const room of indexed) {
      if (!this.roomNeedsSync(room)) {
        continue;
      }
      tasks.push(
        new NextcloudTalkTask(
          'syncRoom',
          new NextcloudTalkTaskPayload({
            token: room.token,
            roomName: room.displayName || room.name || '',
            roomType: room.type,
            roomActivity: room.lastActivity ?? null,
            ...(this.forceRefetch ? { afterId: 0 } : {}),
          }),
        ),
      );
    }

    // Every message Yew has, grouped by conversation, to find ones that went away
    const output: NextcloudTalkTaskOutput[] = [];
    const syncState: Record<string, RoomSyncState | null> = {};
    const known = await this.getKnownExternalIds(EXTERNAL_ID_PREFIX);
    for (const externalId of known) {
      const token = externalId.slice(EXTERNAL_ID_PREFIX.length).split(':')[0];
      if (!indexedTokens.has(token)) {
        output.push(
          new NextcloudTalkTaskOutput({
            code: 200,
            id: externalId,
            deleted: true,
          }),
        );
        syncState[`room:${token}`] = null;
      }
    }

    this.log('handleStart', nextcloudTalkLogs.startComplete, {
      roomCount: indexed.length,
      changedCount: tasks.length,
      removedIdCount: output.length,
    });

    return new NextcloudTalkTaskResult({
      output,
      tasks,
      ...(Object.keys(syncState).length > 0 ? { syncState } : {}),
    });
  }

  private roomNeedsSync(room: TalkRoom): boolean {
    if (this.forceRefetch) {
      return true;
    }
    const saved: RoomSyncState | undefined =
      this.syncState?.[`room:${room.token}`];
    if (!saved) {
      return true;
    }
    if (saved.continuingAt) {
      const since = Date.now() - new Date(saved.continuingAt).getTime();
      if (Number.isFinite(since) && since < CONTINUATION_GRACE_MS) {
        return false;
      }
      return true;
    }
    return (
      (room.lastActivity ?? null) !== saved.activity ||
      lastMessageId(room) > (Number(saved.lastId) || 0)
    );
  }

  /**
   * Reads one conversation's messages after the last saved id, oldest first,
   * and emits new, edited and deleted messages. Stops after
   * MAX_PAGES_PER_TASK pages and queues itself to read the rest.
   */
  private async handleSyncRoom(
    task: NextcloudTalkTask,
  ): Promise<NextcloudTalkTaskResult> {
    const {
      token,
      roomName = '',
      roomType = 0,
      roomActivity = null,
    } = task.payload || {};
    if (!token) {
      this.log('handleSyncRoom', nextcloudTalkLogs.syncRoomInvalidPayload, {});
      return new NextcloudTalkTaskResult();
    }

    const saved: RoomSyncState | undefined = this.syncState?.[`room:${token}`];
    const startId =
      task.payload.afterId !== undefined
        ? Number(task.payload.afterId) || 0
        : Number(saved?.lastId) || 0;

    // Outputs by external id, so a later edit or delete in the same read
    // replaces what an earlier message produced
    const outputs = new Map<string, NextcloudTalkTaskOutput>();
    const edits: TalkMessage[] = [];
    let afterId = startId;
    let readCount = 0;
    let hasMore = true;

    for (let page = 0; page < MAX_PAGES_PER_TASK && hasMore; page += 1) {
      let result: { messages: TalkMessage[]; lastGiven: number | null };
      try {
        result = await this.getMessagesAfter(token, afterId);
      } catch (error) {
        const err = asTaskError(error);
        const status = err?.response?.status;
        // 404: left or deleted; 403/412: not allowed or behind a lobby. The
        // next start removes it if it's gone; otherwise try again later.
        if (status === 404 || status === 403 || status === 412) {
          this.log('handleSyncRoom', nextcloudTalkLogs.syncRoomUnavailable, {
            token,
            status,
          });
          return new NextcloudTalkTaskResult();
        }
        throw error;
      }

      if (result.lastGiven === null) {
        hasMore = false;
        break;
      }
      afterId = result.lastGiven;
      readCount += result.messages.length;

      for (const message of result.messages) {
        await this.applyMessage(message, {
          token,
          roomName,
          roomType,
          outputs,
          edits,
        });
      }
    }

    await this.applyEdits(edits, { token, roomName, roomType, outputs });

    const output = Array.from(outputs.values());
    const deleteCount = output.filter((item) => item.deleted).length;

    this.log('handleSyncRoom', nextcloudTalkLogs.syncRoomComplete, {
      token,
      readCount,
      afterId: startId,
      savedCount: output.length - deleteCount,
      deleteCount,
      hasMore,
    });

    const state: RoomSyncState = {
      lastId: afterId,
      activity: roomActivity,
      continuingAt: hasMore ? new Date().toISOString() : null,
    };
    const tasks = hasMore
      ? [
          new NextcloudTalkTask(
            'syncRoom',
            new NextcloudTalkTaskPayload({
              token,
              roomName,
              roomType,
              roomActivity,
              afterId,
            }),
          ),
        ]
      : [];

    return new NextcloudTalkTaskResult({
      output,
      tasks,
      syncState: { [`room:${token}`]: state },
    });
  }

  /** One message read from the chat, applied to the pending outputs. */
  private async applyMessage(
    message: TalkMessage,
    context: {
      token: string;
      roomName: string;
      roomType: number;
      outputs: Map<string, NextcloudTalkTaskOutput>;
      edits: TalkMessage[];
    },
  ): Promise<void> {
    const { token, outputs } = context;
    const system = message?.systemMessage || '';

    if (system === 'message_edited') {
      if (message.parent?.id) {
        context.edits.push(message.parent);
      }
      return;
    }

    if (system === 'message_deleted') {
      if (message.parent?.id) {
        const externalId = messageExternalId(token, Number(message.parent.id));
        outputs.set(
          externalId,
          new NextcloudTalkTaskOutput({
            code: 200,
            id: externalId,
            deleted: true,
          }),
        );
      }
      return;
    }

    if (system === 'history_cleared') {
      // Everything before this message is gone from the conversation
      const clearedBefore = Number(message.id);
      const prefix = `${EXTERNAL_ID_PREFIX}${token}:`;
      const known = await this.getKnownExternalIds(prefix);
      for (const externalId of [...known, ...outputs.keys()]) {
        if (Number(externalId.slice(prefix.length)) < clearedBefore) {
          outputs.set(
            externalId,
            new NextcloudTalkTaskOutput({
              code: 200,
              id: externalId,
              deleted: true,
            }),
          );
        }
      }
      // Edits read before the clear were to messages that are now gone
      context.edits.length = 0;
      return;
    }

    if (!isIndexable(message)) {
      return;
    }
    const output = this.toOutput({
      message,
      serverUrl: this.serverUrl,
      roomName: context.roomName,
      roomType: context.roomType,
    });
    outputs.set(output.id, output);
  }

  /**
   * Re-saves edited messages. The edit notice carries the message as it is
   * now but without the message it replies to, so that is kept from what
   * was saved before.
   */
  private async applyEdits(
    edits: TalkMessage[],
    context: {
      token: string;
      roomName: string;
      roomType: number;
      outputs: Map<string, NextcloudTalkTaskOutput>;
    },
  ): Promise<void> {
    const { token, outputs } = context;
    if (edits.length === 0) {
      return;
    }
    const states = await this.getContentState(
      edits
        .map((edited) => messageExternalId(token, Number(edited.id)))
        .filter((externalId) => !outputs.has(externalId)),
    );

    for (const edited of edits) {
      const externalId = messageExternalId(token, Number(edited.id));
      const pending = outputs.get(externalId);
      if (pending?.deleted) {
        continue;
      }
      if (!isIndexable(edited)) {
        continue;
      }
      // This integration's own metadata, as toOutput() stores it
      const before = (pending?.content?.metadata?.replyTo ??
        contentStateMetadata(states.get(externalId)).replyTo ??
        null) as NextcloudTalkReplyTo | null;
      outputs.set(
        externalId,
        this.toOutput({
          message: edited,
          serverUrl: this.serverUrl,
          roomName: context.roomName,
          roomType: context.roomType,
          replyTo: before,
        }),
      );
    }
  }

  private toOutput(raw: NextcloudTalkRawMessage): NextcloudTalkTaskOutput {
    const content = this.toContent(raw);
    const seconds = Number(raw.message?.timestamp);
    return new NextcloudTalkTaskOutput({
      code: 200,
      id: messageExternalId(raw.message.token, Number(raw.message.id)),
      content,
      timestamp:
        Number.isFinite(seconds) && seconds > 0
          ? new Date(seconds * 1000)
          : null,
      searchableText: this.toSearchableText(content),
    });
  }

  /**
   * A message as one piece of content: who said it where as the title, the
   * text as the body, preceded by the message it replies to for context.
   */
  public toContent(raw: NextcloudTalkRawMessage): BaseContent {
    const { message, serverUrl, roomName, roomType } = raw;
    const author = String(
      message.actorDisplayName || message.actorId || 'Unknown',
    );
    const text = renderMessage(message);
    const replyTo =
      raw.replyTo !== undefined ? raw.replyTo : toReplyTo(message.parent);

    const body = replyTo
      ? `> ${replyTo.author ? `${replyTo.author}: ` : ''}${replyTo.text.replace(/\n/g, '\n> ')}\n\n${text}`
      : text;

    return {
      title: this.toTitle(author, roomName, roomType),
      body,
      source: `${serverUrl}/call/${message.token}#message_${message.id}`,
      metadata: {
        messageId: Number(message.id),
        roomToken: message.token,
        roomName,
        roomType,
        actorType: message.actorType || null,
        actorId: message.actorId || null,
        author,
        threadId: message.threadId ?? null,
        replyTo: replyTo || null,
        lastEditTimestamp: message.lastEditTimestamp ?? null,
      },
      identities: this.toIdentities(message, author),
    };
  }

  private toTitle(author: string, roomName: string, roomType: number): string {
    if (roomType === ROOM_TYPE_NOTE_TO_SELF) {
      return `${author} in Note to self`;
    }
    if (
      roomType === ROOM_TYPE_ONE_TO_ONE ||
      roomType === ROOM_TYPE_ONE_TO_ONE_FORMER
    ) {
      // A one-to-one conversation is named after the other person
      return roomName && roomName !== author
        ? `${author} to ${roomName}`
        : `${author} (direct message)`;
    }
    return roomName ? `${author} in ${roomName}` : author;
  }

  // The author as sender, people mentioned as participants
  private toIdentities(message: TalkMessage, author: string): Identity[] {
    const identities = new Map<string, Identity>();
    const add = (value: unknown, role: Identity['role']) => {
      const normalized = String(value || '')
        .trim()
        .toLowerCase();
      if (normalized && !identities.has(`${role}:${normalized}`)) {
        identities.set(`${role}:${normalized}`, { value: normalized, role });
      }
    };

    add(author, 'sender');
    if (message.actorType === 'users') {
      add(message.actorId, 'sender');
    }
    const parameters = message.messageParameters;
    if (parameters && !Array.isArray(parameters)) {
      for (const [key, parameter] of Object.entries(parameters)) {
        if (key.startsWith('mention-') && parameter?.type === 'user') {
          add(parameter.name, 'participant');
          add(parameter.id, 'participant');
        }
      }
    }
    return Array.from(identities.values());
  }

  /**
   * Messages after an id, oldest first, without touching read state. Talk
   * answers 304 when there is nothing newer; lastGiven is the id to continue
   * after, which can be past the last message returned when Talk skipped
   * messages the user can't see.
   */
  private async getMessagesAfter(
    token: string,
    afterId: number,
  ): Promise<{ messages: TalkMessage[]; lastGiven: number | null }> {
    const response = await this.request(
      `/ocs/v2.php/apps/spreed/api/v1/chat/${encodeURIComponent(token)}`,
      {
        lookIntoFuture: '1',
        timeout: '0',
        limit: String(PAGE_SIZE),
        lastKnownMessageId: String(afterId),
        includeLastKnown: '0',
        setReadMarker: '0',
        markNotificationsAsRead: '0',
        noStatusUpdate: '1',
      },
    );
    if (response.status === 304) {
      return { messages: [], lastGiven: null };
    }

    const json = await response.json();
    const messages: TalkMessage[] = Array.isArray(json?.ocs?.data)
      ? json.ocs.data
      : [];
    const header = Number(response.headers?.get?.('x-chat-last-given'));
    const highest = messages.reduce(
      (max, message) => Math.max(max, Number(message?.id) || 0),
      0,
    );
    const lastGiven = Number.isFinite(header) && header > 0 ? header : highest;
    if (!lastGiven || lastGiven <= afterId) {
      return { messages, lastGiven: null };
    }
    return { messages, lastGiven };
  }

  /** GET an OCS path and return its `ocs` envelope. */
  private async ocs(
    path: string,
    query: Record<string, string>,
  ): Promise<{ data?: unknown } | undefined> {
    const response = await this.request(path, query);
    const json = await response.json();
    return json?.ocs;
  }

  /**
   * GET a Nextcloud path with the app password as basic auth. A failure
   * throws with `response.status` and `response.headers` set, which the
   * polling processor reads: 401 marks the integration for reauth, 429 and
   * 503 retry after Retry-After. A 304 is returned, not thrown.
   */
  private async request(
    path: string,
    query: Record<string, string>,
  ): Promise<Response> {
    const search = new URLSearchParams({ ...query, format: 'json' });
    const url = `${this.serverUrl}${path}?${search.toString()}`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'OCS-APIRequest': 'true',
        Authorization: `Basic ${Buffer.from(
          `${this.username}:${this.appPassword}`,
        ).toString('base64')}`,
      },
    });

    if (!response.ok && response.status !== 304) {
      const text = await response.text().catch(() => '');
      const error: Error & TaskError = new Error(
        `Nextcloud returned HTTP ${response.status} for ${path}${text ? `: ${text.slice(0, 200)}` : ''}`,
      );
      error.response = {
        status: response.status,
        headers: {
          'retry-after': response.headers?.get?.('retry-after') ?? undefined,
        },
      };
      throw error;
    }

    return response;
  }

  private log(
    method: string,
    template: LogMessage,
    values: Record<string, unknown>,
  ): void {
    if (!this.logger) {
      return;
    }
    this.logger.logWithContext(template.replace(values), {
      module: 'NextcloudTalkIntegration',
      method,
      userIntegrationId: this.userIntegrationId,
    });
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: NextcloudTalkIntegration,
  };
};
