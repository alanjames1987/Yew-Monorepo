import { createHash } from 'crypto';

import type { IntegrationManifest } from '../../common/integration-loader/integration-loader.service';
import { extractFileText } from '../../common/file-text/extract-file-text';
import { FileTextFailure } from '../../common/file-text/file-text.error';
import {
  fileExtension,
  isReadableFilename,
  mimeTypeForFilename,
} from '../../common/file-text/file-types';
import { fileServerLogs } from './file-server.log';
import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  ContentExistenceChecker,
  ContentState,
  contentStateMetadata,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  reservedCredential,
  stringValue,
} from './main';

const DEFAULT_REFRESH_INTERVAL_MINUTES = 1440;
// Used when the manifest has no default, or the saved value isn't a number
const DEFAULT_MAX_DEPTH = 20;
const DEFAULT_MAX_FILE_BYTES = 25 * 1024 * 1024;

export type FileServerTaskType = 'start' | 'listDirectory' | 'downloadFile';

export class FileServerTaskPayload {
  path: string | null; // Directory to list, or the one holding the file
  filename: string | null; // downloadFile only
  depth: number; // How far below the base directory this one is
  visited: string[]; // Directories already listed on the way here
  // downloadFile only: what the directory listing said, so the download
  // doesn't have to list the directory again
  size: number | null;
  modifiedAt: string | null;

  constructor(config: Partial<FileServerTaskPayload>) {
    this.path = config.path || null;
    this.filename = config.filename || null;
    this.depth = config.depth || 0;
    this.visited = config.visited || [];
    this.size = config.size ?? null;
    this.modifiedAt = config.modifiedAt ?? null;
  }
}

export class FileServerTask extends BaseTask<FileServerTaskPayload> {
  type: FileServerTaskType;

  constructor(type: FileServerTaskType, payload: FileServerTaskPayload) {
    super({ type, payload });
    this.type = type;
  }
}

export class FileServerTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: FileServerTask[];

  constructor(config?: Partial<FileServerTaskResult>) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

export interface FileServerEntry {
  name: string;
  // 'other' is anything that might be a directory but isn't followed, such
  // as a link. Files saved under it are kept.
  type: 'file' | 'directory' | 'other';
  size?: number;
  modifiedAt?: Date;
}

export interface FileServerDownload {
  bytes: Buffer;
  size?: number;
  modifiedAt?: Date;
}

/** What a downloaded file is before toContent() maps it. */
export interface FileServerRawFile {
  filename: string;
  path: string;
  size: number;
  modifiedDate: Date | null;
  content: string; // Empty when the text couldn't be read
  mimeType: string;
  textFailure: FileTextFailure | null;
  textTruncated: boolean;
  // When Yew Search downloaded it, which stale_only refreshes by. Not the
  // file's own modifiedDate: an old file would then be downloaded every sync.
  downloadedAt?: string;
  diff?: {
    changed: boolean;
    previousHash: string;
    currentHash: string;
    addedLines: number;
    removedLines: number;
  } | null;
}

/**
 * The server itself can't be reached or refused the login. It fails the
 * task, so the poller retries it and shows the error. Any other error is
 * about one directory or file, and is logged and skipped.
 */
export class FileServerUnavailableError extends Error {}

/**
 * An integration for a place that holds files in directories (FTP, SMB, S3).
 * It walks the directories, downloads new and changed files, reads their
 * text and removes files that are gone. A subclass only says how to list a
 * directory and download a file.
 *
 * The external id is the file's full path, such as `/documents/report.txt`.
 */
export abstract class FileServerIntegration extends BaseIntegration {
  protected baseLocation: string;
  private recursive: boolean;
  private allowedExtensions: Set<string> | null; // null: every type we read
  private maxDepth: number;
  private maxFileBytes: number;
  private refreshMode: 'new_only' | 'stale_only' | 'always';
  private refreshIntervalMinutes: number;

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

    this.baseLocation = normalizeDirectoryPath(
      stringValue(credentials.baseLocation) ?? '',
    );
    // On unless turned off: integrations saved before this setting existed
    // don't have it
    this.recursive =
      credentials.recursive === undefined ||
      String(credentials.recursive) === 'true';
    this.allowedExtensions = parseFileTypes(
      stringValue(credentials.fileTypes) ?? '',
    );
    // Without a usable limit every comparison with it is false, so nothing
    // would ever be skipped
    const maxDepth = Number(this.getCredentialWithManifestDefault('maxDepth'));
    this.maxDepth =
      Number.isFinite(maxDepth) && maxDepth >= 0
        ? Math.floor(maxDepth)
        : DEFAULT_MAX_DEPTH;
    const maxFileBytes = Number(
      this.getCredentialWithManifestDefault('maxFileBytes'),
    );
    this.maxFileBytes =
      Number.isFinite(maxFileBytes) && maxFileBytes > 0
        ? maxFileBytes
        : DEFAULT_MAX_FILE_BYTES;
    const config = reservedCredential(credentials, '__config');
    this.refreshMode = parseRefreshMode(
      credentials.refreshMode || config.refreshMode,
    );
    const interval = Number(
      credentials.refreshIntervalMinutes || config.refreshIntervalMinutes,
    );
    this.refreshIntervalMinutes = Number.isFinite(interval)
      ? Math.max(1, Math.floor(interval))
      : DEFAULT_REFRESH_INTERVAL_MINUTES;
  }

  /**
   * Everything in a directory. It must throw when the listing failed or is
   * incomplete: a file that isn't listed is removed from search.
   */
  protected abstract listEntries(path: string): Promise<FileServerEntry[]>;

  /** One file's bytes, or null when it's larger than maxBytes. */
  protected abstract downloadFile(
    directory: string,
    filename: string,
    maxBytes: number,
  ): Promise<FileServerDownload | null>;

  /** Where the file is, as shown on a result. */
  protected sourceOf(path: string): string {
    return path;
  }

  public async runTask(task: FileServerTask): Promise<FileServerTaskResult> {
    this.logger?.logWithContext(
      fileServerLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );

    if (task.type === 'start') {
      return this.handleListDirectory(
        new FileServerTaskPayload({ path: this.baseLocation }),
      );
    }
    if (task.type === 'listDirectory') {
      return this.handleListDirectory(task.payload);
    }
    if (task.type === 'downloadFile') {
      return this.handleDownloadFile(task.payload);
    }

    this.logger?.warnWithContext(
      fileServerLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new FileServerTaskResult();
  }

  public toContent(raw: FileServerRawFile): BaseContent {
    return {
      title: raw.filename,
      body: raw.content || '',
      source: this.sourceOf(raw.path),
      metadata: {
        path: raw.path,
        size: raw.size,
        modifiedDate: raw.modifiedDate,
        mimeType: raw.mimeType,
        textFailure: raw.textFailure,
        textTruncated: raw.textTruncated,
        diff: raw.diff,
        downloadedAt: raw.downloadedAt,
      },
      identities: [],
    };
  }

  /** Adds the file's path, so files can be found by where they are. */
  public toSearchableText(content: BaseContent): string {
    return [super.toSearchableText(content), content.source]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  private async handleListDirectory(
    payload: FileServerTaskPayload,
  ): Promise<FileServerTaskResult> {
    if (!payload.path) {
      this.warnIncompletePayload('listDirectory');
      return new FileServerTaskResult();
    }

    const directory = normalizeDirectoryPath(payload.path);
    const depth = Number(payload.depth || 0);
    const context = this.logContext('handleListDirectory', directory);
    if (depth > this.maxDepth) {
      this.logger?.logWithContext(
        fileServerLogs.directoryTooDeep.replace({
          path: directory,
          depth,
          maxDepth: this.maxDepth,
        }),
        context,
      );
      return new FileServerTaskResult();
    }

    try {
      const entries = await this.listEntries(directory);
      const files = entries.filter((entry) => {
        return entry.type === 'file';
      });
      const removedIds = await this.findRemovedIds(directory, depth, entries);

      const readable = files.filter((file) => {
        return this.shouldReadFile(file.name);
      });
      const withinLimit = readable.filter((file) => {
        return !(file.size > this.maxFileBytes);
      });
      const savedStates = await this.getContentState(
        readable.map((file) => {
          return joinPath(directory, file.name);
        }),
      );
      const downloads = withinLimit
        .filter((file) => {
          const saved = savedStates.get(joinPath(directory, file.name));
          return this.shouldDownloadFile(saved, file);
        })
        .map((file) => {
          return new FileServerTask(
            'downloadFile',
            new FileServerTaskPayload({
              path: directory,
              filename: file.name,
              size: file.size ?? null,
              modifiedAt: validDate(file.modifiedAt)?.toISOString() ?? null,
            }),
          );
        });
      const tasks = [
        ...downloads,
        ...this.subdirectoryTasks(directory, depth, payload.visited, entries),
      ];

      this.logger?.logWithContext(
        fileServerLogs.directoryListed.replace({
          path: directory,
          itemCount: entries.length,
          readableCount: readable.length,
          existingCount: savedStates.size,
          oversizedCount: readable.length - withinLimit.length,
          deletedCount: removedIds.length,
          taskCount: tasks.length,
        }),
        context,
      );
      return new FileServerTaskResult({
        output: removedIds.map((id) => {
          return new BaseTaskOutput({ code: 200, id, deleted: true });
        }),
        tasks,
      });
    } catch (error) {
      this.logError(
        fileServerLogs.directoryListFailed.replace({
          path: directory,
          error: errorMessage(error),
        }),
        error,
        context,
      );
      // Without its base directory a sync can't do anything, so that's an
      // error to show. One bad subdirectory doesn't fail the whole sync.
      if (depth === 0 || error instanceof FileServerUnavailableError) {
        throw error;
      }
      return new FileServerTaskResult();
    }
  }

  /**
   * Saved files that are gone, or that the settings no longer cover
   * (Trello uwXGQn5l): outside the base directory, in a subdirectory that
   * isn't scanned any more, or of a type the File Types setting now skips.
   * Reconciliation never works this out from a file simply not showing up
   * again, so this is the only place it can come from.
   */
  private async findRemovedIds(
    directory: string,
    depth: number,
    entries: FileServerEntry[],
  ): Promise<string[]> {
    const prefix = directory === '/' ? '/' : `${directory}/`;
    const knownIds = await this.getKnownExternalIds(prefix);
    const filePaths = new Set<string>();
    const directoryPaths = new Set<string>();
    for (const entry of entries) {
      const paths = entry.type === 'file' ? filePaths : directoryPaths;
      paths.add(joinPath(directory, entry.name));
    }
    // A base directory with nothing in it is more likely a disk that isn't
    // mounted, or a listing we couldn't read, than everything in it being
    // removed at once. So nothing is removed until it lists something again.
    if (depth === 0 && entries.length === 0) {
      return [];
    }

    const listsSubdirectories = this.recursive && depth + 1 <= this.maxDepth;
    const removed = [...knownIds].filter((id) => {
      const relative = id.slice(prefix.length);
      if (!relative.includes('/')) {
        return !filePaths.has(id) || !this.shouldReadFile(relative);
      }
      // A subdirectory that exists and is scanned checks its own files. One
      // that's gone, or isn't scanned, never gets a task, so its files are
      // removed from here.
      return (
        !listsSubdirectories ||
        !directoryPaths.has(prefix + relative.split('/')[0])
      );
    });

    // Files from before the base directory moved
    if (depth === 0 && prefix !== '/') {
      for (const id of await this.getKnownExternalIds('/')) {
        if (!id.startsWith(prefix)) {
          removed.push(id);
        }
      }
    }
    return removed;
  }

  private subdirectoryTasks(
    directory: string,
    depth: number,
    visited: string[] | undefined,
    entries: FileServerEntry[],
  ): FileServerTask[] {
    if (!this.recursive || depth + 1 > this.maxDepth) {
      return [];
    }
    const seen = new Set([...(visited || []), directory]);

    return entries
      .filter((entry) => {
        return (
          entry.type === 'directory' &&
          entry.name !== '.' &&
          entry.name !== '..' &&
          !seen.has(joinPath(directory, entry.name))
        );
      })
      .map((entry) => {
        const path = joinPath(directory, entry.name);
        return new FileServerTask(
          'listDirectory',
          new FileServerTaskPayload({
            path,
            depth: depth + 1,
            visited: [...seen, path],
          }),
        );
      });
  }

  private async handleDownloadFile(
    payload: FileServerTaskPayload,
  ): Promise<FileServerTaskResult> {
    const { path: directory, filename } = payload;
    if (!directory || !filename) {
      this.warnIncompletePayload('downloadFile');
      return new FileServerTaskResult();
    }

    const path = joinPath(normalizeDirectoryPath(directory), filename);
    const context = this.logContext('handleDownloadFile', path);
    try {
      const download = await this.downloadFile(
        normalizeDirectoryPath(directory),
        filename,
        this.maxFileBytes,
      );
      if (!download) {
        return new FileServerTaskResult();
      }
      this.logger?.logWithContext(
        fileServerLogs.fileDownloaded.replace({ path }),
        { ...context, size: download.bytes.length },
      );

      // A file we can't read is still saved, without text: it stays findable
      // by name, and isn't downloaded again on every sync.
      const mimeType = mimeTypeForFilename(filename);
      const extracted = await extractFileText({
        bytes: download.bytes,
        filename,
        mimeType,
        maxBytes: this.maxFileBytes,
      });
      const text = extracted.ok ? extracted.text : '';
      const textFailure = extracted.ok === false ? extracted.reason : null;
      const textTruncated = extracted.ok && extracted.truncated;
      if (textFailure || textTruncated) {
        this.logger?.warnWithContext(
          textFailure
            ? fileServerLogs.fileTextNotRead.replace({
                path,
                reason: textFailure,
              })
            : fileServerLogs.fileTextTruncated.replace({ path }),
          context,
        );
      }

      const saved = (await this.getContentState([path])).get(path);
      const modifiedAt =
        download.modifiedAt || validDate(payload.modifiedAt) || null;
      const content = this.toContent({
        filename,
        path,
        size: download.size || payload.size || download.bytes.length,
        modifiedDate: modifiedAt,
        content: text,
        mimeType,
        textFailure,
        textTruncated,
        diff: summarizeDiff(saved?.content?.body, text),
        downloadedAt: this.downloadedAt(saved),
      });
      return new FileServerTaskResult({
        output: [
          new BaseTaskOutput({
            code: 200,
            id: path,
            timestamp: modifiedAt,
            content,
            searchableText: this.toSearchableText(content),
          }),
        ],
      });
    } catch (error) {
      this.logError(
        fileServerLogs.fileDownloadFailed.replace({
          path,
          error: errorMessage(error),
        }),
        error,
        context,
      );
      if (error instanceof FileServerUnavailableError) {
        throw error;
      }
      // Nothing is saved, so the next sync tries this file again
      return new FileServerTaskResult();
    }
  }

  /** The user's own list of file types if they gave one, or every type we read. */
  private shouldReadFile(filename: string): boolean {
    if (this.allowedExtensions) {
      return this.allowedExtensions.has(fileExtension(filename));
    }
    return isReadableFilename(filename);
  }

  private shouldDownloadFile(
    saved: ContentState | undefined,
    file: FileServerEntry,
  ): boolean {
    if (
      !saved ||
      this.forceRefetch ||
      this.refreshMode === 'always' ||
      hasChanged(saved, file)
    ) {
      return true;
    }
    if (this.refreshMode === 'new_only') {
      return false;
    }
    // When we last downloaded it, not when the file itself last changed.
    // Saved before downloadedAt was kept: when it was first saved.
    const savedAt =
      validDate(stringValue(contentStateMetadata(saved).downloadedAt)) ||
      validDate(saved.createdAt);
    return (
      !savedAt ||
      Date.now() - new Date(savedAt).getTime() >=
        this.refreshIntervalMinutes * 60 * 1000
    );
  }

  /**
   * Now, for stale_only to age the file from. Other modes don't use it, so
   * they keep the saved one: a new date would make every file downloaded
   * again look changed, and saved and indexed again.
   */
  private downloadedAt(saved: ContentState | undefined): string {
    const savedAt = stringValue(contentStateMetadata(saved).downloadedAt);
    if (this.refreshMode === 'stale_only' || !validDate(savedAt)) {
      return new Date().toISOString();
    }
    return savedAt;
  }

  private warnIncompletePayload(taskType: FileServerTaskType): void {
    this.logger?.warnWithContext(
      fileServerLogs.taskPayloadIncomplete.replace({ taskType }),
      this.logContext('runTask'),
    );
  }

  protected logContext(method: string, path?: string) {
    return {
      module: this.constructor.name,
      method,
      userIntegrationId: this.userIntegrationId,
      ...(path ? { path } : {}),
    };
  }

  protected logError(
    message: Parameters<IntegrationLogger['errorWithContext']>[0],
    error: unknown,
    context: ReturnType<FileServerIntegration['logContext']>,
  ): void {
    this.logger?.errorWithContext(
      message,
      error instanceof Error ? error.stack || '' : String(error),
      { ...context, errorMessage: errorMessage(error) },
    );
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `documents//2026/` becomes `/documents/2026`, and nothing becomes `/`. */
export function normalizeDirectoryPath(path: string): string {
  const withSlash = `/${path.trim()}`.replace(/\/+/g, '/');
  return withSlash.length > 1 ? withSlash.replace(/\/$/, '') : withSlash;
}

export function joinPath(directory: string, name: string): string {
  return directory === '/' ? `/${name}` : `${directory}/${name}`;
}

/** `.MD, txt` becomes `md` and `txt`. Nothing means every type (null). */
function parseFileTypes(fileTypes: string): Set<string> | null {
  if (!fileTypes.trim()) {
    return null;
  }
  const extensions = fileTypes.split(',').map((extension) => {
    return extension.replace(/\./g, '').trim().toLowerCase();
  });
  return new Set(extensions.filter(Boolean));
}

function parseRefreshMode(
  value: unknown,
): 'new_only' | 'stale_only' | 'always' {
  const mode = String(value || '')
    .trim()
    .toLowerCase();
  return mode === 'always' || mode === 'stale_only' ? mode : 'new_only';
}

function hasChanged(saved: ContentState, file: FileServerEntry): boolean {
  const metadata = contentStateMetadata(saved);
  const savedSize = Number(metadata.size || 0);
  if (savedSize > 0 && file.size > 0 && savedSize !== file.size) {
    return true;
  }
  const savedModified = metadata.modifiedDate
    ? new Date(String(metadata.modifiedDate)).getTime()
    : 0;
  const modified = file.modifiedAt ? new Date(file.modifiedAt).getTime() : 0;
  return Boolean(savedModified && modified && savedModified !== modified);
}

function summarizeDiff(
  previousBody: unknown,
  text: string,
): FileServerRawFile['diff'] {
  if (typeof previousBody !== 'string' || !previousBody) {
    return null;
  }
  const previousLines = new Set(previousBody.split('\n'));
  const lines = new Set(text.split('\n'));
  const previousHash = hashText(previousBody);
  const currentHash = hashText(text);

  return {
    changed: previousHash !== currentHash,
    previousHash,
    currentHash,
    addedLines: [...lines].filter((line) => {
      return !previousLines.has(line);
    }).length,
    removedLines: [...previousLines].filter((line) => {
      return !lines.has(line);
    }).length,
  };
}

function hashText(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** A date, or null when there isn't a usable one. */
function validDate(value: Date | string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
