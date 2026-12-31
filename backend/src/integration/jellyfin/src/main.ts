import { createHash } from 'crypto';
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
  ContentState,
  ContentStateReader,
  KnownExternalIdsReader,
  stringValue,
  CredentialRefresher,
  IntegrationLogger,
  IntegrationCredentials,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { jellyfinLogs } from './jellyfin.log';
import { imageSubtitleToSrt } from './image-subtitle-ocr';

// =============================================================================
// Type Definitions
// =============================================================================

/**
 * Task types - what operations the Jellyfin integration can perform.
 * IMPORTANT: Always include 'start' as the first task type.
 *
 * Flow: start -> listItems (one per page) -> downloadSubtitle (one per track).
 * Each stage returns small, queue-friendly units of work rather than one giant
 * pull, so a library with tens of thousands of episodes stays responsive and
 * the per-track subtitle extraction (a cheap ffmpeg text conversion on the
 * Jellyfin side) is spread across many small Bull jobs.
 *
 * Descriptions: each subtitle record starts with its item's description
 * (overview, cast, genres...) so one record holds both what a title is about
 * and what's said in it. An item with no subtitles gets a description-only
 * record instead (`jellyfin:<itemId>:info`), so every movie, episode, series
 * and described season is findable. When only the description changed,
 * describeSubtitle rebuilds the record from what's stored - no re-download,
 * no OCR.
 */
export type JellyfinTaskType =
  | 'start'
  | 'listItems'
  | 'downloadSubtitle'
  | 'describeSubtitle'
  | 'detectRemovedItems';

// Item types scanned when the integration doesn't set its own. Home videos
// ("Video") are left out: Jellyfin gives a movie's extras the movie's own
// overview, so they'd repeat it.
const DEFAULT_ITEM_TYPES = 'Movie,Episode,Series,Season';
// Most cast members kept in a description; long ensemble lists add noise.
const MAX_CAST = 50;

// detectRemovedItems (XDOa1gnW): abort without deleting if more than this
// share of the items Canknowpy knows about would disappear in one run - a NAS
// share offline or a half-loaded library must never wipe the index.
const MAX_REMOVED_ITEM_FRACTION = 0.1;
// /Items page size for the id-only listing the removed-item check uses.
const ITEM_ID_PAGE_SIZE = 1000;

/**
 * Task payload - data needed to run a task.
 */
export class JellyfinTaskPayload {
  // listItems: zero-based paging offset into /Items.
  startIndex?: number;

  // downloadSubtitle: everything needed to extract + map one subtitle track.
  itemId?: string;
  mediaSourceId?: string;
  streamIndex?: number;
  itemName?: string;
  itemType?: string;
  seriesName?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  language?: string | null;
  codec?: string | null;
  isForced?: boolean;
  isHearingImpaired?: boolean;
  itemEtag?: string | null;
  // True for image-based tracks (DVDSUB/VobSub, PGS): fetched as a bitmap
  // stream and OCR'd to text, rather than downloaded as SRT. See
  // handleDownloadSubtitle + image-subtitle-ocr.ts.
  isImage?: boolean;
  // The item's description, put at the start of the record's body (empty
  // when descriptions are off), its hash for change detection, and the
  // display-only details (runtime, rating...) kept in metadata.
  info?: string;
  infoHash?: string;
  details?: Record<string, unknown>;

  constructor(config: Partial<JellyfinTaskPayload> = {}) {
    this.startIndex = config.startIndex ?? 0;
    this.itemId = config.itemId ?? undefined;
    this.mediaSourceId = config.mediaSourceId ?? undefined;
    this.streamIndex = config.streamIndex ?? undefined;
    this.itemName = config.itemName ?? undefined;
    this.itemType = config.itemType ?? undefined;
    this.seriesName = config.seriesName ?? null;
    this.seasonNumber = config.seasonNumber ?? null;
    this.episodeNumber = config.episodeNumber ?? null;
    this.language = config.language ?? null;
    this.codec = config.codec ?? null;
    this.isForced = config.isForced ?? false;
    this.isHearingImpaired = config.isHearingImpaired ?? false;
    this.itemEtag = config.itemEtag ?? null;
    this.isImage = config.isImage ?? false;
    this.info = config.info ?? '';
    this.infoHash = config.infoHash ?? '';
    this.details = config.details ?? {};
  }
}

/**
 * Task - combines type + payload.
 */
export class JellyfinTask extends BaseTask {
  type: JellyfinTaskType;
  payload: JellyfinTaskPayload;

  constructor(type: JellyfinTaskType, payload: JellyfinTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

/**
 * One timestamped subtitle cue, preserved so timing queries ("at what time is
 * X said") can be answered. Timestamps are kept in their original SRT/VTT form.
 * Stored in content.metadata (not the embedded body) so they never pollute the
 * vectors or searchableText - see toContent.
 */
export interface SubtitleCue {
  start: string; // e.g. "00:01:23,456" (SRT) or "00:01:23.456" (VTT)
  end: string;
  text: string;
}

/**
 * Raw fields fetched for a single subtitle track, before mapping into the
 * consistent BaseContent shape via toContent(). `text` is the cleaned,
 * timestamp-stripped dialogue (the embedded body); `cues` carries the same
 * dialogue WITH timestamps, for retrieval.
 */
export interface JellyfinRawSubtitle {
  itemId: string;
  mediaSourceId: string;
  streamIndex: number;
  itemName: string;
  itemType: string;
  seriesName?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  language?: string | null;
  codec?: string | null;
  isForced?: boolean;
  isHearingImpaired?: boolean;
  itemEtag?: string | null;
  text: string; // cleaned subtitle dialogue (no cue numbers/timestamps)
  cues: SubtitleCue[]; // same dialogue, with original SRT/VTT timestamps
  info?: string; // the item's description, put before the dialogue
  infoHash?: string;
  details?: Record<string, unknown>; // display-only: runtime, rating...
}

/** An item's description, as text for the body and display-only details. */
interface ItemInfo {
  text: string;
  hash: string;
  details: Record<string, unknown>;
}

/**
 * Task output - data to save to database. Must match the polling system's
 * persistence contract (see BaseTaskOutput).
 */
export class JellyfinTaskOutput extends BaseTaskOutput {
  code: number;
  id: string; // maps to DB externalId (idempotency key)
  content: BaseContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    // Omitted for a deleted: true output - a track that's gone carries no
    // content worth saving, just the id of the row to remove.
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

/**
 * Task result - what runTask() returns.
 */
export class JellyfinTaskResult extends BaseTaskResult {
  output: JellyfinTaskOutput[];
  tasks?: JellyfinTask[];

  constructor(config?: Partial<JellyfinTaskResult>) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

// Jellyfin's /Items API: only the fields this integration reads

/** A page of /Items. */
interface JellyfinItemsPage {
  Items?: JellyfinItem[];
  TotalRecordCount?: number;
}

/** A movie, episode, series, season or other library item. */
interface JellyfinItem {
  Id?: string;
  Name?: string;
  Type?: string;
  IsFolder?: boolean;
  SeriesName?: string | null;
  ParentIndexNumber?: number | null;
  IndexNumber?: number | null;
  Etag?: string | null;
  Overview?: string | null;
  Taglines?: string[] | null;
  Genres?: string[] | null;
  Tags?: string[] | null;
  Studios?: { Name?: string | null }[] | null;
  People?: JellyfinPerson[] | null;
  OriginalTitle?: string | null;
  ProductionYear?: number | null;
  PremiereDate?: string | null;
  RunTimeTicks?: number | null;
  CommunityRating?: number | null;
  OfficialRating?: string | null;
  MediaSources?: { Id?: string; MediaStreams?: JellyfinMediaStream[] }[];
}

/** Someone in an item's cast or crew. */
interface JellyfinPerson {
  Name?: string | null;
  Role?: string | null;
  Type?: string | null; // Actor, GuestStar, Director, Writer, Producer...
}

/** An audio, video or subtitle track. */
interface JellyfinMediaStream {
  Index?: number;
  Type?: string;
  Codec?: string | null;
  Language?: string | null;
  Height?: number | null;
  IsForced?: boolean;
  IsHearingImpaired?: boolean;
  IsTextSubtitleStream?: boolean;
}

/**
 * Credentials - connection details for the Jellyfin server.
 */
export class JellyfinAuthCredentials extends BaseAuthCredentials {
  serverUrl: string; // e.g. https://jellyfin.example.com
  apiKey: string; // Dashboard API key (server-wide) or user access token
  userId: string; // Optional - only needed to scope a user access token
  itemTypes: string; // Comma-separated BaseItem types to scan
  pageSize: number; // Items per /Items page
  ocrThreads: number; // CPU threads per image-subtitle OCR job
  // NOTE: indexImageSubtitles (a boolean) is intentionally NOT a field here -
  // BaseAuthCredentials' string index signature only permits string|number, so
  // the boolean is read straight off the raw credentials in the integration.

  constructor(credentials: Partial<JellyfinAuthCredentials>) {
    super();
    this.serverUrl = credentials.serverUrl || '';
    this.apiKey = credentials.apiKey || '';
    this.userId = credentials.userId || '';
    this.itemTypes = credentials.itemTypes || DEFAULT_ITEM_TYPES;
    this.pageSize = Number.isFinite(Number(credentials.pageSize))
      ? Number(credentials.pageSize)
      : 200;
    this.ocrThreads = normalizeOcrThreads(credentials.ocrThreads);
  }
}

// Threads an image-subtitle OCR job may use. Image-subtitle OCR is CPU-bound
// and pegs every core if left uncapped, so this is kept low by default to leave
// CPU for co-located services (e.g. Jellyfin transcoding) and the live API. A
// non-finite/<1 value falls back to the default of 2; see image-subtitle-ocr.ts.
function normalizeOcrThreads(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 2;
}

// Whether to OCR + index image-based subtitle tracks (DVDSUB/PGS). Defaults ON
// (preserving existing behavior); only an explicit false disables it. When off,
// image tracks are left un-indexed but NOT deleted (see handleListItems) -
// text subtitles are unaffected. Config value: manifest `indexImageSubtitles`.
function normalizeIndexImageSubtitles(value: unknown): boolean {
  return !isExplicitlyOff(value);
}

// Whether to index item descriptions (overview, cast, genres...). Defaults ON;
// only an explicit false turns it off. Config value: manifest
// `indexDescriptions`.
function normalizeIndexDescriptions(value: unknown): boolean {
  return !isExplicitlyOff(value);
}

function isExplicitlyOff(value: unknown): boolean {
  return value === false || value === 'false' || value === 0 || value === '0';
}

// The description hash a record was saved with; '' for one saved before
// descriptions existed or with them off.
function storedInfoHash(state: ContentState | undefined): string {
  const hash = contentStateMetadata(state).infoHash;
  return typeof hash === 'string' ? hash : '';
}

// =============================================================================
// Integration Implementation
// =============================================================================

export class JellyfinIntegration extends BaseIntegration {
  private baseUrl: string;
  private apiKey: string;
  private userId: string;
  private itemTypes: string;
  private pageSize: number;
  private ocrThreads: number;
  private indexImageSubtitles: boolean;
  private indexDescriptions: boolean;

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

    this.baseUrl = this.normalizeServerUrl(
      stringValue(credentials.serverUrl) ?? '',
    );
    this.apiKey = stringValue(credentials.apiKey) ?? '';
    this.userId = stringValue(credentials.userId) || '';
    this.itemTypes = stringValue(credentials.itemTypes) || DEFAULT_ITEM_TYPES;
    const parsedPageSize = Number(credentials.pageSize);
    this.pageSize =
      Number.isFinite(parsedPageSize) && parsedPageSize > 0
        ? Math.floor(parsedPageSize)
        : 200;
    this.ocrThreads = normalizeOcrThreads(credentials.ocrThreads);
    // A boolean, so not on the string|number-typed JellyfinAuthCredentials
    this.indexImageSubtitles = normalizeIndexImageSubtitles(
      credentials.indexImageSubtitles,
    );
    this.indexDescriptions = normalizeIndexDescriptions(
      credentials.indexDescriptions,
    );
  }

  /**
   * Validate credentials by hitting an authenticated endpoint.
   */
  public async validateAuthentication(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/System/Info`, {
        headers: this.authHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      if (this.logger) {
        this.logger.logWithContext(
          jellyfinLogs.authenticationValidated.replace({
            serverUrl: this.baseUrl,
          }),
          {
            module: 'JellyfinIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return true;
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          jellyfinLogs.authenticationValidationFailed.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'JellyfinIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
            errorMessage:
              error instanceof Error ? error.message : String(error),
          },
        );
      }
      return false;
    }
  }

  /**
   * Main task runner - routes to the appropriate handler.
   */
  public async runTask(task: JellyfinTask): Promise<JellyfinTaskResult> {
    if (this.logger) {
      this.logger.logWithContext(
        jellyfinLogs.runTaskReceived.replace({ taskType: task.type }),
        {
          module: 'JellyfinIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    if (task.type === 'start') {
      // A fresh sync starts at the first page of the library.
      return await this.handleListItems(
        new JellyfinTask(
          'listItems',
          new JellyfinTaskPayload({ startIndex: 0 }),
        ),
      );
    } else if (task.type === 'listItems') {
      return await this.handleListItems(task);
    } else if (task.type === 'downloadSubtitle') {
      return await this.handleDownloadSubtitle(task);
    } else if (task.type === 'describeSubtitle') {
      return await this.handleDescribeSubtitle(task);
    } else if (task.type === 'detectRemovedItems') {
      return await this.handleDetectRemovedItems();
    }

    if (this.logger) {
      this.logger.warnWithContext(
        jellyfinLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'JellyfinIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    return new JellyfinTaskResult({ output: [], tasks: [] });
  }

  /**
   * Map a raw subtitle track into the consistent BaseContent shape.
   *
   * The item's description, then the dialogue, go in `body` (and therefore
   * into searchableText) - never only in metadata, which is stored but not
   * indexed. One record holding both means a search can match who's in an
   * episode and what's said in it together, and chunking keeps the
   * description as its own passage. The series/show name is folded into
   * `title` so a subtitle stays discoverable by the thing people actually
   * search for.
   */
  public toContent(raw: JellyfinRawSubtitle): BaseContent {
    const { body, infoChars } = this.composeBody(raw.info, raw.text);
    return {
      title: this.buildTitle(raw),
      body,
      source: this.buildSourceUrl(raw.itemId),
      metadata: {
        ...(raw.details ?? {}),
        itemId: raw.itemId,
        mediaSourceId: raw.mediaSourceId,
        streamIndex: raw.streamIndex,
        itemType: raw.itemType,
        seriesName: raw.seriesName ?? null,
        seasonNumber: raw.seasonNumber ?? null,
        episodeNumber: raw.episodeNumber ?? null,
        language: raw.language ?? null,
        codec: raw.codec ?? null,
        isForced: raw.isForced ?? false,
        isHearingImpaired: raw.isHearingImpaired ?? false,
        itemEtag: raw.itemEtag ?? null,
        infoHash: raw.infoHash ?? '',
        // Where the dialogue starts in body, so describeSubtitle can swap the
        // description without downloading the subtitle again.
        infoChars,
        // Timestamped cues - stored for timing retrieval, kept out of body so
        // they don't pollute the embeddings or searchableText.
        cues: raw.cues ?? [],
      },
      identities: [], // no sender/recipient concept for a subtitle
    };
  }

  /**
   * The description-only record for an item with no subtitles: a movie or
   * episode without any, or a series or season (which never have them).
   */
  public toInfoContent(payload: JellyfinTaskPayload): BaseContent {
    const itemId = payload.itemId || '';
    return {
      title: this.buildTitle({
        ...payload,
        itemName: payload.itemName || '',
        language: null,
      }),
      body: payload.info || '',
      source: this.buildSourceUrl(itemId),
      metadata: {
        ...(payload.details ?? {}),
        itemId,
        itemType: payload.itemType || '',
        seriesName: payload.seriesName ?? null,
        seasonNumber: payload.seasonNumber ?? null,
        episodeNumber: payload.episodeNumber ?? null,
        itemEtag: payload.itemEtag ?? null,
        infoHash: payload.infoHash ?? '',
      },
      identities: [],
    };
  }

  /** Description, a blank line, then dialogue; and where the dialogue starts. */
  private composeBody(
    info: string | undefined,
    dialogue: string,
  ): { body: string; infoChars: number } {
    if (!info) {
      return { body: dialogue || '', infoChars: 0 };
    }
    const prefix = `${info}\n\n`;
    return { body: `${prefix}${dialogue || ''}`, infoChars: prefix.length };
  }

  /**
   * Searchable text = title/body (base default) plus the series name, so an
   * episode's subtitle is findable by its show title even though that lives in
   * metadata, not the dialogue body. Capped to keep the index lean.
   */
  public toSearchableText(content: BaseContent): string {
    const seriesName =
      typeof content.metadata?.seriesName === 'string'
        ? content.metadata.seriesName
        : '';
    return [super.toSearchableText(content), seriesName]
      .filter(Boolean)
      .join(' ')
      .trim()
      .substring(0, 50000);
  }

  // =============================================================================
  // Task Handlers
  // =============================================================================

  /**
   * List one page of library items, enqueue a subtitle download per new/changed
   * text track, detect per-item deleted tracks, and enqueue the next page.
   */
  private async handleListItems(
    task: JellyfinTask,
  ): Promise<JellyfinTaskResult> {
    const output: JellyfinTaskOutput[] = [];
    const tasks: JellyfinTask[] = [];
    const startIndex = Number(task.payload.startIndex || 0);

    if (this.logger) {
      this.logger.logWithContext(
        jellyfinLogs.listItemsStarted.replace({
          startIndex,
          limit: this.pageSize,
        }),
        {
          module: 'JellyfinIntegration',
          method: 'handleListItems',
          userIntegrationId: this.userIntegrationId,
          startIndex,
          limit: this.pageSize,
        },
      );
    }

    try {
      const url = this.buildItemsUrl(startIndex);
      const response = await fetch(url, { headers: this.authHeaders() });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as JellyfinItemsPage;
      const items: JellyfinItem[] = Array.isArray(data?.Items)
        ? data.Items
        : [];
      const total = Number(data?.TotalRecordCount ?? 0);

      // Each item's description, built once and shared by its tracks.
      const infos = new Map<string, ItemInfo>();
      for (const item of items) {
        if (item?.Id) {
          infos.set(item.Id, this.buildItemInfo(item));
        }
      }

      // Collect every candidate track id - and every item's possible
      // description-only record - across the page so change-detection
      // (getContentState) is a single batched lookup rather than per-track.
      const candidates = this.collectSubtitleCandidates(items, infos);
      const existingStates = await this.getContentState([
        ...candidates.map((candidate) => candidate.id),
        ...items
          .filter((item) => item?.Id)
          .map((item) => this.buildInfoId(item.Id as string)),
      ]);
      const infoRecords = this.collectInfoRecords(
        items,
        infos,
        candidates,
        existingStates,
      );

      // Per-item delete detection: a subtitle id previously saved under an
      // item that is still present, but whose track is no longer among its
      // text streams, is emitted as deleted. (A whole item vanishing from the
      // library is out of scope for v1 - it needs a full-library diff that a
      // single paged task can't do.)
      let deleteCount = 0;
      for (const item of items) {
        const itemId = item?.Id;
        if (!itemId) {
          continue;
        }
        const currentIds = new Set(
          [...candidates, ...infoRecords]
            .filter((candidate) => candidate.itemId === itemId)
            .map((candidate) => candidate.id),
        );
        const knownIds = await this.getKnownExternalIds(`jellyfin:${itemId}:`);
        for (const knownId of knownIds) {
          if (!currentIds.has(knownId)) {
            output.push(
              new JellyfinTaskOutput({
                code: 200,
                id: knownId,
                deleted: true,
              }),
            );
            deleteCount++;
          }
        }
      }

      // Enqueue a download for each new or changed track. Each queued
      // download logs why (new / changed / forced); skipped tracks are
      // counted in the page summary - so the logs show exactly which tracks
      // a sync re-fetched (and re-OCR'd) and which it left alone.
      let downloadCount = 0;
      let describeCount = 0;
      let unchangedCount = 0;
      let imageDisabledCount = 0;
      for (const candidate of candidates) {
        const reason = this.downloadReason(
          existingStates.get(candidate.id),
          candidate,
        );
        if (!reason) {
          unchangedCount++;
          continue;
        }
        // Only the description changed: rebuild the record from what's
        // stored, with no download and no OCR (so image tracks too, even
        // with OCR off).
        if (reason === 'description') {
          tasks.push(new JellyfinTask('describeSubtitle', candidate.payload));
          describeCount++;
          continue;
        }
        // Image-subtitle OCR is opt-out (manifest `indexImageSubtitles`). When
        // off, skip enqueuing image tracks (no fetch/OCR). They're still kept as
        // candidates above, so delete-detection counts them as present and
        // already-indexed image subs are NOT removed - this only stops new ones.
        if (candidate.payload.isImage && !this.indexImageSubtitles) {
          imageDisabledCount++;
          continue;
        }
        tasks.push(new JellyfinTask('downloadSubtitle', candidate.payload));
        downloadCount++;
        this.logger?.logWithContext(
          jellyfinLogs.downloadQueued.replace({
            subtitleId: candidate.id,
            reason: candidate.payload.isImage ? `${reason}, image/OCR` : reason,
          }),
          {
            module: 'JellyfinIntegration',
            method: 'handleListItems',
            userIntegrationId: this.userIntegrationId,
            subtitleId: candidate.id,
            reason,
          },
        );
      }

      // Description-only records need no download, so they're saved here.
      let infoCount = 0;
      for (const record of infoRecords) {
        if (!this.infoRecordChanged(existingStates.get(record.id), record)) {
          unchangedCount++;
          continue;
        }
        const content = this.toInfoContent(record.payload);
        output.push(
          new JellyfinTaskOutput({
            code: 200,
            id: record.id,
            timestamp: null,
            content,
            searchableText: this.toSearchableText(content),
          }),
        );
        infoCount++;
      }

      // Enqueue the next page if the library extends beyond this one.
      const hasNext = startIndex + items.length < total && items.length > 0;
      if (hasNext) {
        tasks.push(
          new JellyfinTask(
            'listItems',
            new JellyfinTaskPayload({ startIndex: startIndex + items.length }),
          ),
        );
      } else {
        // Last page of a complete listing (a failed page throws above and
        // never gets here): check for whole items removed from Jellyfin
        // (XDOa1gnW). Per-track removal on present items is handled above.
        tasks.push(
          new JellyfinTask('detectRemovedItems', new JellyfinTaskPayload()),
        );
      }

      if (this.logger) {
        this.logger.logWithContext(
          jellyfinLogs.listItemsPageComplete.replace({
            itemCount: items.length,
            startIndex,
            total,
            downloadCount,
            describeCount,
            infoCount,
            deleteCount,
            unchangedCount,
            imageDisabledCount,
            hasNext,
          }),
          {
            module: 'JellyfinIntegration',
            method: 'handleListItems',
            userIntegrationId: this.userIntegrationId,
            startIndex,
            itemCount: items.length,
            total,
            downloadCount,
            describeCount,
            infoCount,
            deleteCount,
            hasNext,
          },
        );
      }
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          jellyfinLogs.errorListingItems.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'JellyfinIntegration',
            method: 'handleListItems',
            userIntegrationId: this.userIntegrationId,
            startIndex,
            errorMessage:
              error instanceof Error ? error.message : String(error),
          },
        );
      }
      // Return what we have (don't fail the whole sync over one bad page).
    }

    return new JellyfinTaskResult({ output, tasks });
  }

  /**
   * Whole-item removal (XDOa1gnW): runs once per sync, after the last
   * listItems page. Compares every item still in Jellyfin with every item
   * Canknowpy holds records for, and emits deletes for all record ids of items
   * that are gone. The pipeline then soft-deletes them and removes them from
   * OpenSearch.
   *
   * Compares against ALL video items (MediaTypes=Video) plus every series,
   * season and collection, not just the configured itemTypes: Canknowpy's ids
   * don't record an item's type, and an item whose type was removed from the
   * settings is still in Jellyfin - so changing settings never deletes
   * content.
   *
   * Fails safe - nothing is deleted when the listing errors, returns no
   * items, or would remove more than MAX_REMOVED_ITEM_FRACTION of the known
   * items in one run.
   */
  private async handleDetectRemovedItems(): Promise<JellyfinTaskResult> {
    const context = {
      module: 'JellyfinIntegration',
      method: 'handleDetectRemovedItems',
      userIntegrationId: this.userIntegrationId,
    };

    let currentItemIds: Set<string>;
    try {
      currentItemIds = await this.fetchAllItemIds();
    } catch (error) {
      this.logger?.errorWithContext(
        jellyfinLogs.errorDetectingRemovedItems.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      return new JellyfinTaskResult({ output: [], tasks: [] });
    }

    if (currentItemIds.size === 0) {
      this.logger?.warnWithContext(
        jellyfinLogs.detectRemovedItemsSkippedEmpty,
        context,
      );
      return new JellyfinTaskResult({ output: [], tasks: [] });
    }

    // Known ids are `jellyfin:<itemId>:<mediaSourceId>:<stream>` (subtitles)
    // and `jellyfin:<itemId>:info` (descriptions).
    const knownIdsByItem = new Map<string, string[]>();
    for (const id of await this.getKnownExternalIds('jellyfin:')) {
      const itemId = id.split(':')[1];
      if (!itemId) continue;
      const ids = knownIdsByItem.get(itemId) ?? [];
      ids.push(id);
      knownIdsByItem.set(itemId, ids);
    }

    const removedItemIds = Array.from(knownIdsByItem.keys()).filter(
      (itemId) => !currentItemIds.has(itemId),
    );

    if (
      knownIdsByItem.size > 0 &&
      removedItemIds.length / knownIdsByItem.size > MAX_REMOVED_ITEM_FRACTION
    ) {
      this.logger?.warnWithContext(
        jellyfinLogs.detectRemovedItemsGuardTripped.replace({
          removedCount: removedItemIds.length,
          knownCount: knownIdsByItem.size,
          percent: Math.round(
            (removedItemIds.length / knownIdsByItem.size) * 100,
          ),
          limit: Math.round(MAX_REMOVED_ITEM_FRACTION * 100),
        }),
        context,
      );
      return new JellyfinTaskResult({ output: [], tasks: [] });
    }

    const output: JellyfinTaskOutput[] = [];
    for (const itemId of removedItemIds) {
      for (const id of knownIdsByItem.get(itemId) ?? []) {
        output.push(new JellyfinTaskOutput({ code: 200, id, deleted: true }));
      }
    }

    this.logger?.logWithContext(
      jellyfinLogs.detectRemovedItemsComplete.replace({
        currentCount: currentItemIds.size,
        knownCount: knownIdsByItem.size,
        removedCount: removedItemIds.length,
        deleteCount: output.length,
      }),
      { ...context, removedCount: removedItemIds.length },
    );

    return new JellyfinTaskResult({ output, tasks: [] });
  }

  /**
   * Every item id in the library that can have a record: video items, plus
   * the series, seasons and collections that hold them (folders, so not
   * MediaTypes=Video).
   */
  private async fetchAllItemIds(): Promise<Set<string>> {
    const ids = new Set<string>();
    await this.collectItemIds(ids, { MediaTypes: 'Video' });
    await this.collectItemIds(ids, {
      IncludeItemTypes: 'Series,Season,BoxSet',
    });
    return ids;
  }

  /** Adds the ids of every item matching filter, via paged id-only /Items. */
  private async collectItemIds(
    ids: Set<string>,
    filter: Record<string, string>,
  ): Promise<void> {
    for (let startIndex = 0; ; startIndex += ITEM_ID_PAGE_SIZE) {
      const params = new URLSearchParams({
        Recursive: 'true',
        ...filter,
        StartIndex: String(startIndex),
        Limit: String(ITEM_ID_PAGE_SIZE),
        EnableTotalRecordCount: 'true',
        EnableImages: 'false',
        EnableUserData: 'false',
        SortBy: 'Id',
        SortOrder: 'Ascending',
      });
      if (this.userId) {
        params.set('userId', this.userId);
      }
      const response = await fetch(`${this.baseUrl}/Items?${params}`, {
        headers: this.authHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as JellyfinItemsPage;
      const items: JellyfinItem[] = Array.isArray(data?.Items)
        ? data.Items
        : [];
      for (const item of items) {
        if (item?.Id) ids.add(String(item.Id));
      }
      const total = Number(data?.TotalRecordCount ?? 0);
      if (items.length === 0 || startIndex + items.length >= total) {
        return;
      }
    }
  }

  /**
   * Download and index a single subtitle track as plain text.
   */
  private async handleDownloadSubtitle(
    task: JellyfinTask,
  ): Promise<JellyfinTaskResult> {
    const output: JellyfinTaskOutput[] = [];
    const tasks: JellyfinTask[] = [];
    const payload = task.payload;

    if (
      !payload.itemId ||
      !payload.mediaSourceId ||
      payload.streamIndex === undefined ||
      payload.streamIndex === null
    ) {
      this.logger?.warnWithContext(
        jellyfinLogs.downloadSubtitleInvalidPayload,
        {
          module: 'JellyfinIntegration',
          method: 'handleDownloadSubtitle',
          userIntegrationId: this.userIntegrationId,
          itemId: payload.itemId,
        },
      );
      return new JellyfinTaskResult({ output, tasks });
    }

    const id = this.buildSubtitleId(
      payload.itemId,
      payload.mediaSourceId,
      payload.streamIndex,
    );

    if (this.logger) {
      this.logger.logWithContext(
        jellyfinLogs.downloadSubtitleStarted.replace({ subtitleId: id }),
        {
          module: 'JellyfinIntegration',
          method: 'handleDownloadSubtitle',
          userIntegrationId: this.userIntegrationId,
          subtitleId: id,
        },
      );
    }

    try {
      // Image tracks are fetched as a bitmap stream (Jellyfin's `.sup`
      // endpoint, actually an MKV); text tracks are fetched as SRT.
      const streamUrl = this.buildSubtitleStreamUrl(
        payload.itemId,
        payload.mediaSourceId,
        payload.streamIndex,
        payload.isImage ? 'sup' : 'srt',
      );
      const response = await fetch(streamUrl, { headers: this.authHeaders() });
      if (!response.ok) {
        if (this.logger) {
          this.logger.warnWithContext(
            jellyfinLogs.subtitleExtractFailed.replace({
              status: response.status,
              subtitleId: id,
            }),
            {
              module: 'JellyfinIntegration',
              method: 'handleDownloadSubtitle',
              userIntegrationId: this.userIntegrationId,
              subtitleId: id,
              status: response.status,
            },
          );
        }
        // Retryable server/transient statuses rethrow so PollingProcessor can
        // back off; a permanent failure just yields no persisted output.
        if ([429, 500, 502, 503, 504].includes(response.status)) {
          throw new Error(`HTTP ${response.status}`);
        }
        return new JellyfinTaskResult({ output, tasks });
      }

      // Text subs are already SRT; image subs are OCR'd to SRT here. Either
      // path yields SRT, so the downstream cue parsing is identical - timing
      // comes from the subtitle's own timestamps, and for image tracks the
      // dialogue text comes from Tesseract.
      let srt: string;
      if (payload.isImage) {
        try {
          srt = await imageSubtitleToSrt(
            Buffer.from(await response.arrayBuffer()),
            payload.language,
            this.ocrThreads,
          );
        } catch (ocrError) {
          // A single unreadable/unsupported image track must NOT fail the whole
          // sync - rethrowing here would flip the integration to `error` (and
          // retry-storm the rest of the library). Log it and skip this one
          // track: return no output so the task completes cleanly and polling
          // moves on to the next track. Name the actual item/track (not just the
          // opaque id or subtile-ocr's temp path) so the failing file is findable.
          if (this.logger) {
            const errorMessage =
              ocrError instanceof Error ? ocrError.message : String(ocrError);
            const itemLabel =
              [
                payload.seriesName,
                this.formatEpisodeCode(
                  payload.seasonNumber,
                  payload.episodeNumber,
                ),
                payload.itemName,
              ]
                .filter(Boolean)
                .join(' - ') ||
              payload.itemName ||
              payload.itemId ||
              'unknown';
            this.logger.warnWithContext(
              jellyfinLogs.imageSubtitleSkipped.replace({
                item: itemLabel,
                language: payload.language || 'unknown',
                codec: payload.codec || 'unknown',
                streamIndex: String(payload.streamIndex),
                subtitleId: id,
                error: errorMessage,
              }),
              {
                module: 'JellyfinIntegration',
                method: 'handleDownloadSubtitle',
                userIntegrationId: this.userIntegrationId,
                subtitleId: id,
                item: itemLabel,
                language: payload.language || null,
                codec: payload.codec || null,
                streamIndex: payload.streamIndex,
                errorMessage,
              },
            );
          }
          return new JellyfinTaskResult({ output, tasks });
        }
      } else {
        srt = await response.text();
      }
      const text = this.cleanSubtitleText(srt);
      const cues = this.parseSubtitleCues(srt);

      const content = this.toContent(this.rawFromPayload(payload, text, cues));

      output.push(
        new JellyfinTaskOutput({
          code: 200,
          id,
          timestamp: null,
          content,
          searchableText: this.toSearchableText(content),
        }),
      );

      if (this.logger) {
        this.logger.logWithContext(
          jellyfinLogs.downloadedSubtitle.replace({
            subtitleId: id,
            charCount: text.length,
          }),
          {
            module: 'JellyfinIntegration',
            method: 'handleDownloadSubtitle',
            userIntegrationId: this.userIntegrationId,
            subtitleId: id,
            charCount: text.length,
          },
        );
      }
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          jellyfinLogs.errorDownloadingSubtitle.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'JellyfinIntegration',
            method: 'handleDownloadSubtitle',
            userIntegrationId: this.userIntegrationId,
            subtitleId: id,
            errorMessage:
              error instanceof Error ? error.message : String(error),
          },
        );
      }
      // Rethrow so the polling processor's retry/backoff can handle transient
      // failures; a permanent one simply never produces output.
      throw error;
    }

    return new JellyfinTaskResult({ output, tasks });
  }

  /**
   * Swap the description at the start of an already-indexed subtitle record,
   * keeping its dialogue and cues: no download, no OCR. Falls back to a full
   * download when nothing is stored to rebuild from.
   */
  private async handleDescribeSubtitle(
    task: JellyfinTask,
  ): Promise<JellyfinTaskResult> {
    const payload = task.payload;
    if (
      !payload.itemId ||
      !payload.mediaSourceId ||
      payload.streamIndex === undefined ||
      payload.streamIndex === null
    ) {
      this.logger?.warnWithContext(
        jellyfinLogs.downloadSubtitleInvalidPayload,
        {
          module: 'JellyfinIntegration',
          method: 'handleDescribeSubtitle',
          userIntegrationId: this.userIntegrationId,
          itemId: payload.itemId,
        },
      );
      return new JellyfinTaskResult({ output: [], tasks: [] });
    }

    const id = this.buildSubtitleId(
      payload.itemId,
      payload.mediaSourceId,
      payload.streamIndex,
    );
    const state = (await this.getContentState([id])).get(id);
    const storedBody = state?.content?.body;
    if (typeof storedBody !== 'string') {
      return await this.handleDownloadSubtitle(task);
    }

    const metadata = contentStateMetadata(state);
    const infoChars =
      typeof metadata.infoChars === 'number' ? metadata.infoChars : 0;
    const cues = Array.isArray(metadata.cues)
      ? (metadata.cues as SubtitleCue[])
      : [];
    const content = this.toContent(
      this.rawFromPayload(payload, storedBody.slice(infoChars), cues),
    );

    this.logger?.logWithContext(
      jellyfinLogs.describedSubtitle.replace({ subtitleId: id }),
      {
        module: 'JellyfinIntegration',
        method: 'handleDescribeSubtitle',
        userIntegrationId: this.userIntegrationId,
        subtitleId: id,
      },
    );

    return new JellyfinTaskResult({
      output: [
        new JellyfinTaskOutput({
          code: 200,
          id,
          timestamp: null,
          content,
          searchableText: this.toSearchableText(content),
        }),
      ],
      tasks: [],
    });
  }

  // =============================================================================
  // Helper Methods
  // =============================================================================

  /** A subtitle track's raw fields, from its task payload plus its dialogue. */
  private rawFromPayload(
    payload: JellyfinTaskPayload,
    text: string,
    cues: SubtitleCue[],
  ): JellyfinRawSubtitle {
    return {
      itemId: payload.itemId || '',
      mediaSourceId: payload.mediaSourceId || '',
      streamIndex: payload.streamIndex ?? 0,
      itemName: payload.itemName || '',
      itemType: payload.itemType || '',
      seriesName: payload.seriesName ?? null,
      seasonNumber: payload.seasonNumber ?? null,
      episodeNumber: payload.episodeNumber ?? null,
      language: payload.language ?? null,
      codec: payload.codec ?? null,
      isForced: payload.isForced ?? false,
      isHearingImpaired: payload.isHearingImpaired ?? false,
      itemEtag: payload.itemEtag ?? null,
      text,
      cues,
      info: payload.info ?? '',
      infoHash: payload.infoHash ?? '',
      details: payload.details ?? {},
    };
  }

  /**
   * An item's description: the text that starts its records' bodies
   * (searchable) and details only shown (runtime, rating, resolution...).
   * Empty when descriptions are off. Watched/favourite state and file paths
   * are left out on purpose.
   */
  private buildItemInfo(item: JellyfinItem): ItemInfo {
    if (!this.indexDescriptions) {
      return { text: '', hash: '', details: {} };
    }
    const clean = (value: unknown): string =>
      typeof value === 'string' ? value.trim() : '';
    const list = (values: unknown): string[] =>
      Array.from(
        new Set(
          (Array.isArray(values) ? values : []).map(clean).filter(Boolean),
        ),
      );
    const people = Array.isArray(item.People) ? item.People : [];
    // Each person once, with their role for cast (a character name); crew
    // roles just repeat the job ("Director").
    const credits = (
      type: string,
      { withRole = false, limit = Infinity } = {},
    ): string[] => {
      const byName = new Map<string, string>();
      for (const person of people) {
        const name = clean(person?.Name);
        if (!name || clean(person?.Type) !== type || byName.has(name)) {
          continue;
        }
        const role = withRole ? clean(person?.Role) : '';
        byName.set(name, role ? `${name} (${role})` : name);
      }
      return Array.from(byName.values()).slice(0, limit);
    };

    const year =
      typeof item.ProductionYear === 'number' ? item.ProductionYear : null;
    const heading = this.buildTitle({
      itemName: item.Name || '',
      seriesName: item.SeriesName ?? null,
      seasonNumber: item.ParentIndexNumber ?? null,
      episodeNumber: item.IndexNumber ?? null,
    });
    const originalTitle = clean(item.OriginalTitle);
    const lines = [
      year && heading ? `${heading} (${year})` : heading,
      clean(item.Overview),
      ...list(item.Taglines).map((tagline) => `Tagline: ${tagline}`),
    ];
    const labelled: Array<[string, string[]]> = [
      ['Genres', list(item.Genres)],
      ['Cast', credits('Actor', { withRole: true, limit: MAX_CAST })],
      [
        'Guest stars',
        credits('GuestStar', { withRole: true, limit: MAX_CAST }),
      ],
      ['Directed by', credits('Director')],
      ['Written by', credits('Writer')],
      ['Studios', list((item.Studios ?? []).map((studio) => studio?.Name))],
      ['Tags', list(item.Tags)],
      [
        'Original title',
        originalTitle && originalTitle !== clean(item.Name)
          ? [originalTitle]
          : [],
      ],
    ];
    for (const [label, values] of labelled) {
      if (values.length > 0) {
        lines.push(`${label}: ${values.join(', ')}`);
      }
    }
    const text = lines.filter(Boolean).join('\n');

    const streams = (item.MediaSources ?? []).flatMap((source) =>
      Array.isArray(source?.MediaStreams) ? source.MediaStreams : [],
    );
    const height = Math.max(
      0,
      ...streams
        .filter((stream) => stream?.Type === 'Video')
        .map((stream) => Number(stream?.Height) || 0),
    );
    const audioLanguages = list(
      streams
        .filter((stream) => stream?.Type === 'Audio')
        .map((stream) => stream?.Language),
    );
    const details: Record<string, unknown> = {};
    if (typeof item.RunTimeTicks === 'number' && item.RunTimeTicks > 0) {
      // Jellyfin ticks are 100ns
      details.runtimeMinutes = Math.round(item.RunTimeTicks / 600_000_000);
    }
    if (clean(item.OfficialRating)) {
      details.officialRating = clean(item.OfficialRating);
    }
    if (typeof item.CommunityRating === 'number') {
      details.communityRating = item.CommunityRating;
    }
    if (clean(item.PremiereDate)) {
      details.premiereDate = clean(item.PremiereDate);
    }
    if (year) {
      details.productionYear = year;
    }
    if (height > 0) {
      details.resolution = height >= 2000 ? '4K' : `${height}p`;
    }
    if (audioLanguages.length > 0) {
      details.audioLanguages = audioLanguages;
    }

    const hash = createHash('sha256')
      .update(JSON.stringify([text, details]))
      .digest('hex');
    return { text, hash, details };
  }

  /**
   * Items that get a description-only record: those with no subtitle track
   * that is, or will be, indexed. A series always gets one; a season or other
   * folder only when it has its own overview (most seasons have none, and an
   * empty "Season 3" record would be noise).
   */
  private collectInfoRecords(
    items: JellyfinItem[],
    infos: Map<string, ItemInfo>,
    candidates: Array<{
      id: string;
      itemId: string;
      payload: JellyfinTaskPayload;
    }>,
    existingStates: Map<string, ContentState>,
  ): Array<{ id: string; itemId: string; payload: JellyfinTaskPayload }> {
    if (!this.indexDescriptions) {
      return [];
    }
    const records: Array<{
      id: string;
      itemId: string;
      payload: JellyfinTaskPayload;
    }> = [];
    for (const item of items) {
      const itemId = item?.Id;
      const info = itemId ? infos.get(itemId) : undefined;
      if (!itemId || !info?.text) {
        continue;
      }
      const hasSubtitleRecords = candidates.some(
        (candidate) =>
          candidate.itemId === itemId &&
          (!candidate.payload.isImage ||
            this.indexImageSubtitles ||
            existingStates.has(candidate.id)),
      );
      if (hasSubtitleRecords) {
        continue;
      }
      const needsOverview = item.IsFolder === true && item.Type !== 'Series';
      if (needsOverview && !(item.Overview ?? '').trim()) {
        continue;
      }
      records.push({
        id: this.buildInfoId(itemId),
        itemId,
        payload: new JellyfinTaskPayload({
          itemId,
          itemName: item.Name || '',
          itemType: item.Type || '',
          seriesName: item.SeriesName ?? null,
          // A season's own number is its IndexNumber
          seasonNumber:
            item.Type === 'Season'
              ? (item.IndexNumber ?? null)
              : (item.ParentIndexNumber ?? null),
          episodeNumber:
            item.Type === 'Season' ? null : (item.IndexNumber ?? null),
          itemEtag: item.Etag ?? null,
          info: info.text,
          infoHash: info.hash,
          details: info.details,
        }),
      });
    }
    return records;
  }

  /** Whether a description-only record is new or its description changed. */
  private infoRecordChanged(
    existingState: ContentState | undefined,
    record: { payload: JellyfinTaskPayload },
  ): boolean {
    if (this.forceRefetch || !existingState) {
      return true;
    }
    return storedInfoHash(existingState) !== (record.payload.infoHash ?? '');
  }

  /**
   * Flatten a page of items into one candidate per readable subtitle track:
   * text tracks (SRT) are downloaded directly, and image tracks (DVDSUB/VobSub,
   * PGS) are OCR'd to text at download time (see handleDownloadSubtitle +
   * image-subtitle-ocr.ts). Tracks in formats we can read neither way are
   * skipped.
   */
  private collectSubtitleCandidates(
    items: JellyfinItem[],
    infos: Map<string, ItemInfo>,
  ): Array<{
    id: string;
    itemId: string;
    payload: JellyfinTaskPayload;
  }> {
    const candidates: Array<{
      id: string;
      itemId: string;
      payload: JellyfinTaskPayload;
    }> = [];

    for (const item of items) {
      const itemId = item?.Id;
      if (!itemId) {
        continue;
      }
      const info = infos.get(itemId);
      const mediaSources = Array.isArray(item?.MediaSources)
        ? item.MediaSources
        : [];

      for (const source of mediaSources) {
        const mediaSourceId = source?.Id || itemId;
        const streams = Array.isArray(source?.MediaStreams)
          ? source.MediaStreams
          : [];

        for (const stream of streams) {
          const isText = this.isTextSubtitleStream(stream);
          const isImage = !isText && this.isImageSubtitleStream(stream);
          if (!isText && !isImage) {
            continue;
          }
          const id = this.buildSubtitleId(itemId, mediaSourceId, stream.Index);
          candidates.push({
            id,
            itemId,
            payload: new JellyfinTaskPayload({
              itemId,
              mediaSourceId,
              streamIndex: stream.Index,
              itemName: item?.Name || '',
              itemType: item?.Type || '',
              seriesName: item?.SeriesName ?? null,
              seasonNumber: item?.ParentIndexNumber ?? null,
              episodeNumber: item?.IndexNumber ?? null,
              language: stream?.Language ?? null,
              codec: stream?.Codec ?? null,
              isForced: Boolean(stream?.IsForced),
              isHearingImpaired: Boolean(stream?.IsHearingImpaired),
              itemEtag: item?.Etag ?? null,
              isImage,
              info: info?.text ?? '',
              infoHash: info?.hash ?? '',
              details: info?.details ?? {},
            }),
          });
        }
      }
    }

    return candidates;
  }

  /**
   * A subtitle stream is indexable only if Jellyfin reports it as text.
   * IsTextSubtitleStream is the authoritative flag; fall back to a codec
   * allow-list if the server omits it on an older version.
   */
  private isTextSubtitleStream(
    stream: JellyfinMediaStream | undefined,
  ): boolean {
    if (!stream || stream.Type !== 'Subtitle') {
      return false;
    }
    if (typeof stream.IsTextSubtitleStream === 'boolean') {
      return stream.IsTextSubtitleStream;
    }
    const codec = String(stream.Codec || '').toLowerCase();
    const textCodecs = [
      'subrip',
      'srt',
      'ass',
      'ssa',
      'webvtt',
      'vtt',
      'mov_text',
      'ttml',
      'text',
      'dvbteletext',
    ];
    return textCodecs.includes(codec);
  }

  /**
   * Image/bitmap subtitle tracks we can OCR to text (DVDSUB/VobSub, PGS).
   * These carry no text - the pixels are rasterized subtitles - so they're
   * fetched as a bitmap stream and run through OCR (see handleDownloadSubtitle
   * + image-subtitle-ocr.ts). Any other non-text subtitle codec is left out.
   */
  private isImageSubtitleStream(
    stream: JellyfinMediaStream | undefined,
  ): boolean {
    if (!stream || stream.Type !== 'Subtitle') {
      return false;
    }
    const codec = String(stream.Codec || '').toLowerCase();
    const imageCodecs = [
      'dvd_subtitle',
      'dvdsub',
      'vobsub',
      'hdmv_pgs_subtitle',
      'pgssub',
      'pgs',
    ];
    return imageCodecs.includes(codec);
  }

  /**
   * Decide whether a track needs (re)downloading. New tracks always download.
   * A previously-indexed track only re-downloads when the item's Etag changed
   * (subtitle swapped/added on re-scan). When no Etag is available, an already
   * indexed track is left alone so a daily poll never re-runs ffmpeg
   * needlessly.
   */
  /** Why a track should be (re-)downloaded, or null to skip it as unchanged. */
  private downloadReason(
    existingState: ContentState | undefined,
    candidate: { payload: JellyfinTaskPayload },
  ): 'forced' | 'new' | 'changed' | 'description' | null {
    // Force re-sync: re-download every track regardless of stored Etag. This
    // is the path that backfills data the ingest shape didn't capture before
    // (e.g. subtitle cue timestamps added in Auz1hq17) - a normal poll skips
    // these because the media item's Etag is unchanged.
    if (this.forceRefetch) {
      return 'forced';
    }
    if (!existingState) {
      return 'new';
    }
    const storedItemEtag = contentStateMetadata(existingState).itemEtag;
    const storedEtag =
      typeof storedItemEtag === 'string' ? storedItemEtag : null;
    const currentEtag = candidate.payload.itemEtag ?? null;
    if (currentEtag && storedEtag && currentEtag !== storedEtag) {
      return 'changed';
    }
    // Same subtitle, new description (or one indexed before descriptions):
    // only the start of the body needs rebuilding.
    if (storedInfoHash(existingState) !== (candidate.payload.infoHash ?? '')) {
      return 'description';
    }
    return null;
  }

  /**
   * Turn an SRT/VTT payload into plain dialogue: drop cue numbers, timestamp
   * lines, WEBVTT/NOTE headers and inline tags, then collapse whitespace.
   */
  private cleanSubtitleText(raw: string): string {
    if (!raw) {
      return '';
    }
    const lines = raw.replace(/\r/g, '').split('\n');
    const kept: string[] = [];
    for (const original of lines) {
      let line = original.trim();
      if (!line) {
        continue;
      }
      // Timestamp cue line (SRT and VTT both use "-->").
      if (line.includes('-->')) {
        continue;
      }
      // WEBVTT header / NOTE blocks / cue-setting metadata.
      if (/^WEBVTT/i.test(line) || /^NOTE\b/i.test(line)) {
        continue;
      }
      if (/^(Kind|Language):/i.test(line)) {
        continue;
      }
      // Pure cue index (a line that is only a number).
      if (/^\d+$/.test(line)) {
        continue;
      }
      // Strip inline tags like <i>, </i>, <c.whatever>, {\an8} ASS overrides.
      line = line
        .replace(/<[^>]+>/g, '')
        .replace(/\{\\[^}]*\}/g, '')
        .trim();
      if (line) {
        kept.push(line);
      }
    }
    return kept.join('\n').trim();
  }

  /**
   * Parse an SRT/VTT payload into structured, timestamped cues. Timestamps are
   * kept in their original "HH:MM:SS,mmm" (SRT) / "HH:MM:SS.mmm" (VTT) form, and
   * cue text is stripped of inline tags the same way cleanSubtitleText strips
   * the body, so a cue's text matches a slice of the indexed dialogue. These go
   * in metadata (not body) so timing is retrievable without polluting the
   * embeddings - see toContent.
   */
  private parseSubtitleCues(raw: string): SubtitleCue[] {
    if (!raw) {
      return [];
    }
    const lines = raw.replace(/\r/g, '').split('\n');
    const cues: SubtitleCue[] = [];
    let i = 0;
    while (i < lines.length) {
      const arrowIndex = lines[i].indexOf('-->');
      if (arrowIndex === -1) {
        i++;
        continue;
      }
      const start = lines[i].slice(0, arrowIndex).trim();
      // VTT appends cue settings after the end time (e.g. "... align:start") -
      // keep only the leading timestamp token.
      const end = lines[i]
        .slice(arrowIndex + 3)
        .trim()
        .split(/\s+/)[0];
      i++;
      const textLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        const cleaned = lines[i]
          .trim()
          .replace(/<[^>]+>/g, '')
          .replace(/\{\\[^}]*\}/g, '')
          .trim();
        if (cleaned) {
          textLines.push(cleaned);
        }
        i++;
      }
      const text = textLines.join(' ').trim();
      if (start && end && text) {
        cues.push({ start, end, text });
      }
    }
    return cues;
  }

  private buildTitle(raw: {
    itemName: string;
    seriesName?: string | null;
    seasonNumber?: number | null;
    episodeNumber?: number | null;
    language?: string | null;
  }): string {
    const parts: string[] = [];
    if (raw.seriesName) {
      parts.push(raw.seriesName);
    }
    const episodeCode = this.formatEpisodeCode(
      raw.seasonNumber,
      raw.episodeNumber,
    );
    if (episodeCode) {
      parts.push(episodeCode);
    }
    if (raw.itemName) {
      parts.push(raw.itemName);
    }
    let title = parts.filter(Boolean).join(' - ');
    if (raw.language) {
      title = `${title} [${raw.language}]`;
    }
    return title || 'Untitled';
  }

  private formatEpisodeCode(
    season?: number | null,
    episode?: number | null,
  ): string | null {
    if (
      season === undefined ||
      season === null ||
      episode === undefined ||
      episode === null
    ) {
      return null;
    }
    const pad = (value: number) => String(value).padStart(2, '0');
    return `S${pad(season)}E${pad(episode)}`;
  }

  private buildSourceUrl(itemId: string): string {
    return `${this.baseUrl}/web/#/details?id=${encodeURIComponent(itemId)}`;
  }

  private buildInfoId(itemId: string): string {
    return `jellyfin:${itemId}:info`;
  }

  private buildSubtitleId(
    itemId: string,
    mediaSourceId: string,
    streamIndex: number,
  ): string {
    return `jellyfin:${itemId}:${mediaSourceId}:${streamIndex}`;
  }

  private buildItemsUrl(startIndex: number): string {
    const params = new URLSearchParams({
      Recursive: 'true',
      IncludeItemTypes: this.itemTypes,
      Fields:
        'MediaSources,Etag,Overview,Taglines,Genres,Studios,People,Tags,OriginalTitle',
      StartIndex: String(startIndex),
      Limit: String(this.pageSize),
      EnableTotalRecordCount: 'true',
      EnableImages: 'false',
      SortBy: 'Id',
      SortOrder: 'Ascending',
    });
    if (this.userId) {
      params.set('userId', this.userId);
    }
    return `${this.baseUrl}/Items?${params.toString()}`;
  }

  private buildSubtitleStreamUrl(
    itemId: string,
    mediaSourceId: string,
    streamIndex: number,
    format = 'srt',
  ): string {
    return `${this.baseUrl}/Videos/${encodeURIComponent(
      itemId,
    )}/${encodeURIComponent(mediaSourceId)}/Subtitles/${streamIndex}/Stream.${format}`;
  }

  /**
   * Jellyfin 12 only accepts the token via the Authorization header using the
   * MediaBrowser scheme (X-Emby-Token and the api_key query param are rejected
   * with 401); that scheme is also accepted by 10.x, so it's the safe choice.
   */
  private authHeaders(): Record<string, string> {
    return {
      Authorization: `MediaBrowser Token="${this.apiKey}", Client="Canknowpy", Device="Canknowpy", DeviceId="yew-search", Version="1.0.0"`,
    };
  }

  private normalizeServerUrl(serverUrl: string): string {
    return String(serverUrl || '')
      .trim()
      .replace(/\/+$/, '');
  }
}

// =============================================================================
// Registration
// =============================================================================

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: JellyfinIntegration,
  };
};
