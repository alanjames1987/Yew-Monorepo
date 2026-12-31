import manifest from '../manifest.json';
import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
  ContentExistenceChecker,
  ContentStateReader,
  Identity,
  KnownExternalIdsReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  reservedCredential,
  TaskError,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import type { LogMessage } from '../../../common/logger/create-logs.helper';
import { trelloLogs } from './trello.log';

// =============================================================================
// Type Definitions
// =============================================================================

/**
 * Flow: start -> syncBoard (one per board that changed).
 *
 * start lists the boards the token can see and compares each board's
 * dateLastActivity with the one saved after its last sync, so a quiet board
 * costs one shared API call. syncBoard reads a whole board in three calls
 * (lists, cards with checklists/members/attachments, comments) and emits one
 * output per card whose text changed.
 */
export type TrelloTaskType = 'start' | 'syncBoard';

const API_BASE = 'https://api.trello.com/1';

// Trello's board comment listing pages at 1000; stop after this many pages
// so one board can't spin forever.
const COMMENT_PAGE_SIZE = 1000;
const MAX_COMMENT_PAGES = 20;

// A board is read in full at least this often even when Trello reports no
// new activity, as a safety net for changes that don't move the board's
// dateLastActivity.
const FULL_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

const EXTERNAL_ID_PREFIX = 'trello:';

export class TrelloTaskPayload {
  boardId?: string;
  boardName?: string;
  boardUrl?: string;
  boardActivity?: string | null;

  constructor(config: Partial<TrelloTaskPayload> = {}) {
    this.boardId = config.boardId;
    this.boardName = config.boardName;
    this.boardUrl = config.boardUrl;
    this.boardActivity = config.boardActivity ?? null;
  }
}

export class TrelloTask extends BaseTask {
  type: TrelloTaskType;
  payload: TrelloTaskPayload;

  constructor(type: TrelloTaskType, payload: TrelloTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

// Trello's REST API as this integration requests it: only the fields asked
// for (see the `fields` query on each call) and read.

export interface TrelloBoard {
  id: string;
  name?: string;
  url?: string;
  shortLink?: string;
  dateLastActivity?: string | null;
}

interface TrelloList {
  id: string;
  name: string;
}

export interface TrelloCard {
  id: string;
  name?: string;
  desc?: string;
  idList?: string;
  labels?: { name?: string }[];
  due?: string | null;
  dueComplete?: boolean;
  url?: string;
  shortLink?: string;
  checklists?: {
    name?: string;
    checkItems?: { name?: string; state?: string; pos?: number }[];
  }[];
  members?: { fullName?: string; username?: string }[];
  attachments?: { name?: string }[];
}

// A comment, as a commentCard action
interface TrelloCommentAction {
  id: string;
  date?: string;
  data?: { card?: { id?: string }; text?: string };
  memberCreator?: { fullName?: string; username?: string };
}

export interface TrelloRawComment {
  author: string;
  date: string;
  text: string;
}

/**
 * One card with everything toContent needs: the card as Trello returns it
 * from /boards/{id}/cards, plus its board, list and comments.
 */
export interface TrelloRawCard {
  card: TrelloCard;
  boardId: string;
  boardName: string;
  listName: string;
  comments: TrelloRawComment[];
}

export class TrelloTaskOutput extends BaseTaskOutput {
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

export class TrelloTaskResult extends BaseTaskResult {
  output: TrelloTaskOutput[];
  tasks?: TrelloTask[];

  constructor(config?: Partial<TrelloTaskResult>) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
    if (config?.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export class TrelloAuthCredentials extends BaseAuthCredentials {
  apiKey: string;
  token: string;
  boards: string;

  constructor(credentials: Partial<TrelloAuthCredentials>) {
    super();
    this.apiKey = credentials?.apiKey || '';
    this.token = credentials?.token || '';
    this.boards = credentials?.boards || '';
  }
}

// What sync_state keeps per board, under the key `board:<boardId>`
interface BoardSyncState {
  activity: string | null;
  syncedAt: string;
}

// =============================================================================
// Helpers
// =============================================================================

/** The external id of a card: its board first, so a board's cards share a prefix. */
export function cardExternalId(boardId: string, cardId: string): string {
  return `${EXTERNAL_ID_PREFIX}${boardId}:${cardId}`;
}

/** A Trello id is a Mongo ObjectId; its first 4 bytes are when it was made. */
export function trelloIdTimestamp(id: string): Date | null {
  const seconds = parseInt(String(id || '').substring(0, 8), 16);
  return Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000)
    : null;
}

/**
 * The user's Boards field split into lowercase entries. A board link becomes
 * its short link, so "https://trello.com/b/eeXNaXff/canknowpy" matches.
 */
export function parseBoardFilter(value: string): string[] {
  return String(value || '')
    .split(',')
    .map((entry) => {
      const trimmed = entry.trim();
      const link = trimmed.match(/trello\.com\/b\/([A-Za-z0-9]+)/);
      return (link ? link[1] : trimmed).toLowerCase();
    })
    .filter(Boolean);
}

/** Whether a board is one the user listed: by id, short link or name. */
export function boardMatches(board: TrelloBoard, filter: string[]): boolean {
  if (filter.length === 0) {
    return true;
  }
  const keys = [board.id, board.shortLink, board.name]
    .filter(Boolean)
    .map((value: string) => String(value).toLowerCase());
  return filter.some((entry) => keys.includes(entry));
}

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

// =============================================================================
// Integration Implementation
// =============================================================================

export class TrelloIntegration extends BaseIntegration {
  private apiKey: string;
  private token: string;
  private boardFilter: string[];
  private syncState: Record<string, BoardSyncState | undefined>;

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

    this.apiKey = String(credentials?.apiKey || '').trim();
    this.token = String(credentials?.token || '').trim();
    this.boardFilter = parseBoardFilter(String(credentials?.boards || ''));
    // This integration's own sync state, as it saved it
    this.syncState = reservedCredential(credentials, '__syncState') as Record<
      string,
      BoardSyncState | undefined
    >;
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      const me = await this.get<{ id?: string; username?: string }>(
        '/members/me',
        { fields: 'id,username' },
      );
      this.log('validateAuthentication', trelloLogs.authenticationValidated, {
        username: me?.username || me?.id || '',
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (this.logger) {
        this.logger.errorWithContext(
          trelloLogs.authenticationValidationFailed.replace({ error: message }),
          error instanceof Error ? error.stack || '' : message,
          {
            module: 'TrelloIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return false;
    }
  }

  public async runTask(task: TrelloTask): Promise<TrelloTaskResult> {
    this.log('runTask', trelloLogs.runTaskReceived, { taskType: task.type });

    if (task.type === 'start') {
      return await this.handleStart();
    } else if (task.type === 'syncBoard') {
      return await this.handleSyncBoard(task);
    }

    if (this.logger) {
      this.logger.warnWithContext(
        trelloLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'TrelloIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        },
      );
    }
    return new TrelloTaskResult();
  }

  /**
   * Lists the boards to index and queues a syncBoard for each one that
   * changed. Cards of boards that are no longer indexed (closed, left, or
   * taken out of the Boards field) are removed here.
   */
  private async handleStart(): Promise<TrelloTaskResult> {
    const boards = await this.get<TrelloBoard[]>('/members/me/boards', {
      filter: 'open',
      fields: 'id,name,url,shortLink,dateLastActivity',
    });
    const indexed = (boards || []).filter((board) =>
      boardMatches(board, this.boardFilter),
    );
    const indexedIds = new Set(indexed.map((board) => board.id));

    const tasks: TrelloTask[] = [];
    for (const board of indexed) {
      if (!this.boardNeedsSync(board)) {
        continue;
      }
      tasks.push(
        new TrelloTask(
          'syncBoard',
          new TrelloTaskPayload({
            boardId: board.id,
            boardName: board.name,
            boardUrl: board.url,
            boardActivity: board.dateLastActivity ?? null,
          }),
        ),
      );
    }

    // Every card Canknowpy has, grouped by board, to find boards that went away
    const output: TrelloTaskOutput[] = [];
    const syncState: Record<string, BoardSyncState | null> = {};
    const known = await this.getKnownExternalIds(EXTERNAL_ID_PREFIX);
    for (const externalId of known) {
      const boardId = externalId.slice(EXTERNAL_ID_PREFIX.length).split(':')[0];
      if (!indexedIds.has(boardId)) {
        output.push(
          new TrelloTaskOutput({ code: 200, id: externalId, deleted: true }),
        );
        syncState[`board:${boardId}`] = null;
      }
    }

    this.log('handleStart', trelloLogs.startComplete, {
      boardCount: indexed.length,
      changedCount: tasks.length,
      removedIdCount: output.length,
    });

    return new TrelloTaskResult({
      output,
      tasks,
      ...(Object.keys(syncState).length > 0 ? { syncState } : {}),
    });
  }

  private boardNeedsSync(board: TrelloBoard): boolean {
    if (this.forceRefetch) {
      return true;
    }
    const saved: BoardSyncState | undefined =
      this.syncState?.[`board:${board.id}`];
    if (!saved) {
      return true;
    }
    if ((board.dateLastActivity ?? null) !== saved.activity) {
      return true;
    }
    const syncedAt = new Date(saved.syncedAt).getTime();
    return (
      !Number.isFinite(syncedAt) ||
      Date.now() - syncedAt > FULL_SYNC_INTERVAL_MS
    );
  }

  /** Reads one board and emits its new and changed cards, and removed ones. */
  private async handleSyncBoard(task: TrelloTask): Promise<TrelloTaskResult> {
    const {
      boardId,
      boardName = '',
      boardActivity = null,
    } = task.payload || {};
    if (!boardId) {
      this.log('handleSyncBoard', trelloLogs.syncBoardInvalidPayload, {});
      return new TrelloTaskResult();
    }

    const lists = await this.get<TrelloList[]>(`/boards/${boardId}/lists`, {
      fields: 'id,name',
    });
    const listNames = new Map<string, string>(
      (lists || []).map((list) => [list.id, list.name]),
    );

    // Open cards on open lists: archived cards and lists drop out, and their
    // cards are removed below like deleted ones
    const cards = await this.get<TrelloCard[]>(`/boards/${boardId}/cards`, {
      fields: 'id,name,desc,idList,labels,due,dueComplete,url,shortLink',
      checklists: 'all',
      checklist_fields: 'name',
      members: 'true',
      member_fields: 'fullName,username',
      attachments: 'true',
      attachment_fields: 'name,url',
    });

    const comments = await this.getBoardComments(boardId);

    const output: TrelloTaskOutput[] = [];
    const contents = new Map<
      string,
      { content: BaseContent; card: TrelloCard }
    >();
    for (const card of cards || []) {
      const content = this.toContent({
        card,
        boardId,
        boardName,
        listName: listNames.get(card.idList) || '',
        comments: comments.get(card.id) || [],
      });
      contents.set(cardExternalId(boardId, card.id), { content, card });
    }

    // Skip cards whose text hasn't changed since Canknowpy saved them
    const states = this.forceRefetch
      ? new Map()
      : await this.getContentState(Array.from(contents.keys()));
    for (const [externalId, { content, card }] of contents) {
      const searchableText = this.toSearchableText(content);
      const saved = states.get(externalId);
      if (
        saved &&
        saved.searchableText === searchableText &&
        saved.content?.source === content.source
      ) {
        continue;
      }
      output.push(
        new TrelloTaskOutput({
          code: 200,
          id: externalId,
          content,
          timestamp: trelloIdTimestamp(card.id),
          searchableText,
        }),
      );
    }

    // Cards Canknowpy has for this board that Trello no longer shows
    const known = await this.getKnownExternalIds(
      `${EXTERNAL_ID_PREFIX}${boardId}:`,
    );
    let deleteCount = 0;
    for (const externalId of known) {
      if (!contents.has(externalId)) {
        output.push(
          new TrelloTaskOutput({ code: 200, id: externalId, deleted: true }),
        );
        deleteCount += 1;
      }
    }

    this.log('handleSyncBoard', trelloLogs.syncBoardComplete, {
      boardId,
      cardCount: contents.size,
      savedCount: output.length - deleteCount,
      deleteCount,
    });

    const state: BoardSyncState = {
      activity: boardActivity,
      syncedAt: new Date().toISOString(),
    };
    return new TrelloTaskResult({
      output,
      syncState: { [`board:${boardId}`]: state },
    });
  }

  /** Every comment on a board, oldest first, grouped by card id. */
  private async getBoardComments(
    boardId: string,
  ): Promise<Map<string, TrelloRawComment[]>> {
    const byCard = new Map<string, TrelloRawComment[]>();
    let before: string | undefined;

    for (let page = 0; page < MAX_COMMENT_PAGES; page += 1) {
      const actions = await this.get<TrelloCommentAction[]>(
        `/boards/${boardId}/actions`,
        {
          filter: 'commentCard',
          limit: String(COMMENT_PAGE_SIZE),
          fields: 'data,date',
          memberCreator_fields: 'fullName,username',
          ...(before ? { before } : {}),
        },
      );
      for (const action of actions || []) {
        const cardId = action?.data?.card?.id;
        const text = action?.data?.text;
        if (!cardId || !text) {
          continue;
        }
        const list = byCard.get(cardId) || [];
        list.push({
          author:
            action.memberCreator?.fullName ||
            action.memberCreator?.username ||
            '',
          date: action.date || '',
          text,
        });
        byCard.set(cardId, list);
      }
      if (!actions || actions.length < COMMENT_PAGE_SIZE) {
        break;
      }
      before = actions[actions.length - 1].id;
    }

    for (const list of byCard.values()) {
      list.sort((a, b) => a.date.localeCompare(b.date));
    }
    return byCard;
  }

  /**
   * A card as one piece of content. Everything searchable goes in the body:
   * where the card is, its labels and due date, description, checklists,
   * comments and attachment names.
   */
  public toContent(raw: TrelloRawCard): BaseContent {
    const { card, boardName, listName, comments } = raw;
    const sections: string[] = [];

    const place = [
      boardName ? `Board: ${boardName}` : '',
      listName ? `List: ${listName}` : '',
    ].filter(Boolean);
    if (place.length > 0) {
      sections.push(place.join(' · '));
    }

    const labels = (card.labels || [])
      .map((label) => label?.name)
      .filter(Boolean);
    if (labels.length > 0) {
      sections.push(`Labels: ${labels.join(', ')}`);
    }

    if (card.due) {
      sections.push(
        `Due: ${formatDate(card.due)}${card.dueComplete ? ' (complete)' : ''}`,
      );
    }

    const description = String(card.desc || '').trim();
    if (description) {
      sections.push(description);
    }

    for (const checklist of card.checklists || []) {
      const items = (checklist.checkItems || [])
        .slice()
        .sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0))
        .map(
          (item) => `- [${item.state === 'complete' ? 'x' : ' '}] ${item.name}`,
        );
      sections.push(
        [`Checklist: ${checklist.name || ''}`.trim(), ...items].join('\n'),
      );
    }

    if (comments.length > 0) {
      sections.push(
        [
          'Comments:',
          ...comments.map((comment) => {
            const who = [comment.author, formatDate(comment.date)]
              .filter(Boolean)
              .join(', ');
            return `${who ? `${who}: ` : ''}${comment.text}`;
          }),
        ].join('\n'),
      );
    }

    const attachments = (card.attachments || [])
      .map((attachment) => attachment?.name)
      .filter(Boolean);
    if (attachments.length > 0) {
      sections.push(`Attachments: ${attachments.join(', ')}`);
    }

    return {
      title: String(card.name || '').trim() || '(Untitled card)',
      body: sections.join('\n\n'),
      source: card.url || '',
      metadata: {
        cardId: card.id,
        shortLink: card.shortLink || null,
        boardId: raw.boardId,
        boardName,
        listId: card.idList || null,
        listName,
        labels,
        due: card.due || null,
        dueComplete: Boolean(card.dueComplete),
      },
      identities: this.toIdentities(card, comments),
    };
  }

  // Card members and comment authors, by full name and username
  private toIdentities(
    card: TrelloCard,
    comments: TrelloRawComment[],
  ): Identity[] {
    const values = new Set<string>();
    for (const member of card.members || []) {
      for (const value of [member?.fullName, member?.username]) {
        if (value) {
          values.add(String(value).toLowerCase());
        }
      }
    }
    for (const comment of comments) {
      if (comment.author) {
        values.add(comment.author.toLowerCase());
      }
    }
    return Array.from(values).map((value) => ({
      value,
      role: 'participant' as const,
    }));
  }

  /**
   * GET a Trello API path. The key and token go in the Authorization header,
   * not the URL, so they never land in logs. A failure throws with
   * `response.status` and `response.headers` set, which the polling
   * processor reads: 401 marks the integration for reauth, 429 retries
   * after Retry-After.
   */
  private async get<T>(
    path: string,
    query: Record<string, string>,
  ): Promise<T> {
    const url = `${API_BASE}${path}?${new URLSearchParams(query).toString()}`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        Authorization: `OAuth oauth_consumer_key="${this.apiKey}", oauth_token="${this.token}"`,
      },
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      const error: Error & TaskError = new Error(
        `Trello returned HTTP ${response.status} for ${path}${text ? `: ${text.slice(0, 200)}` : ''}`,
      );
      error.response = {
        status: response.status,
        headers: {
          'retry-after': response.headers?.get?.('retry-after') ?? undefined,
        },
      };
      throw error;
    }

    return (await response.json()) as T;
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
      module: 'TrelloIntegration',
      method,
      userIntegrationId: this.userIntegrationId,
    });
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: TrelloIntegration,
  };
};
