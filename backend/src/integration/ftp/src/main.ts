import manifest from '../manifest.json';
import { Client, FileInfo } from 'basic-ftp';
import { createHash } from 'crypto';
import { Writable } from 'stream';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
  ContentExistenceChecker,
  ContentState,
  contentStateMetadata,
  reservedCredential,
  stringValue,
  CredentialRefresher,
  IntegrationLogger,
  ContentStateReader,
  KnownExternalIdsReader,
  IntegrationCredentials,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { ftpLogs } from './ftp.log';

// =============================================================================
// Type Definitions
// =============================================================================

/**
 * Task types - what operations the FTP integration can perform
 * IMPORTANT: Always include 'start' as the first task type
 */
export type FtpTaskType = 'start' | 'listDirectory' | 'downloadFile';

/**
 * Task payload - data needed to run a task
 */
export class FtpTaskPayload {
  path?: string | null; // Directory path or file path
  filename?: string | null; // Filename for downloadFile task
  depth?: number; // Traversal depth for listDirectory
  visited?: string[]; // Canonical visited directories

  constructor(config: Partial<FtpTaskPayload>) {
    this.path = config.path || null;
    this.filename = config.filename || null;
    this.depth = config.depth || 0;
    this.visited = config.visited || [];
  }
}

/**
 * Task - combines type + payload
 */
export class FtpTask extends BaseTask {
  type: FtpTaskType;
  payload: FtpTaskPayload;

  constructor(type: FtpTaskType, payload: FtpTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

/**
 * Raw fields fetched for a single FTP file, before mapping into the consistent
 * BaseContent shape via toContent(). `diff` lives in metadata afterward but is
 * computed from the previous BaseContent.body (see computeDiffSummary).
 */
export interface FtpRawFile {
  filename: string; // Name of the file (e.g., "report.txt")
  path: string; // Full path to the file including extension (e.g., "/documents/report.txt")
  size: number; // File size in bytes
  modifiedDate: Date | null; // Last modification date from FTP server
  content: string; // Text content of the file
  mimeType: string; // Detected or inferred MIME type
  encoding: string; // Character encoding used (utf-8, ascii, etc.)
  diff?: {
    changed: boolean;
    previousHash: string;
    currentHash: string;
    addedLines: number;
    removedLines: number;
  } | null;
}

/**
 * Task output - data to save to database
 * This structure is directly consumed by the polling system
 *
 * IMPORTANT: The output shape must match the polling system's persistence contract.
 */
export class FtpTaskOutput extends BaseTaskOutput {
  code: number; // FTP emits only successful persisted outputs with code 200
  id: string; // Unique identifier from source system (maps to DB externalId)
  content: BaseContent; // Consistent content shape (maps to DB content JSON)
  timestamp: Date | null; // File modification date (maps to DB externalTimestamp)
  searchableText: string; // Full-text search content (REQUIRED, maps to DB searchableText)

  constructor(config: {
    code: number;
    id: string;
    // Omitted for a deleted: true output - a file that's gone from the
    // server carries no content worth saving, just the id of the row to
    // remove (see ContentReconciliationService).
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
 * Task result - what runTask() returns
 */
export class FtpTaskResult extends BaseTaskResult {
  output: FtpTaskOutput[];
  tasks?: FtpTask[];

  constructor(config?: Partial<FtpTaskResult>) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

/**
 * Credentials - authentication data for FTP server
 */
export class FtpAuthCredentials extends BaseAuthCredentials {
  host: string; // FTP server hostname or IP
  port: number; // FTP server port (default: 21)
  username: string; // FTP username
  password: string; // FTP password
  baseLocation: string; // Starting directory path
  recursive: string; // Whether to recursively traverse subdirectories (stored as string for BaseAuthCredentials compatibility)
  secure: string; // Whether to use FTPS (stored as string for BaseAuthCredentials compatibility)
  fileTypes: string; // Optional comma-separated file extensions (e.g., ".md,.txt")
  maxDepth: number; // Max recursion depth
  maxFileBytes: number; // Max bytes to download per file
  refreshMode: string; // new_only | stale_only | always
  refreshIntervalMinutes: number; // TTL for stale checks

  constructor(credentials: Partial<FtpAuthCredentials>) {
    super();
    this.host = credentials.host || '';
    this.port = credentials.port || 21;
    this.username = credentials.username || '';
    this.password = credentials.password || '';
    this.baseLocation = credentials.baseLocation || '/';
    // Convert any input to string for storage (BaseAuthCredentials requires string | number)
    this.recursive =
      credentials.recursive !== undefined
        ? String(credentials.recursive)
        : 'true'; // Default true
    this.secure =
      credentials.secure !== undefined ? String(credentials.secure) : 'false'; // Default false
    this.fileTypes = credentials.fileTypes || '';
    this.maxDepth = Number.isFinite(Number(credentials.maxDepth))
      ? Number(credentials.maxDepth)
      : 8;
    this.maxFileBytes = Number.isFinite(Number(credentials.maxFileBytes))
      ? Number(credentials.maxFileBytes)
      : 5 * 1024 * 1024;
    this.refreshMode = String(credentials.refreshMode || 'new_only');
    this.refreshIntervalMinutes = Number.isFinite(
      Number(credentials.refreshIntervalMinutes),
    )
      ? Number(credentials.refreshIntervalMinutes)
      : 1440;
  }
}

// =============================================================================
// Integration Implementation
// =============================================================================

export class FtpIntegration extends BaseIntegration {
  private ftpClient: Client;
  private baseLocation: string;
  private recursive: boolean;
  private secure: boolean;
  private allowedExtensions: Set<string> | null; // Normalized extensions (without periods)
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

    this.ftpClient = new Client();
    // basic-ftp lists the login directory for ''
    this.baseLocation = stringValue(credentials.baseLocation) ?? '';
    // Convert string back to boolean (credentials store as strings due to BaseAuthCredentials constraint).
    // Saved integrations from before this field existed have no `recursive` key at all - manifest
    // default is true, so undefined must mean true here, not false.
    this.recursive =
      credentials.recursive === undefined
        ? true
        : String(credentials.recursive) === 'true';
    this.secure = String(credentials.secure) === 'true';
    this.allowedExtensions = this.parseFileTypes(
      stringValue(credentials.fileTypes) || undefined,
    );
    // Not set means no limit (Infinity: nothing is ever over it)
    this.maxDepth =
      credentials.maxDepth === undefined
        ? Infinity
        : Number(credentials.maxDepth);
    this.maxFileBytes =
      credentials.maxFileBytes === undefined
        ? Infinity
        : Number(credentials.maxFileBytes);
    const config = reservedCredential(credentials, '__config');
    this.refreshMode = this.parseRefreshMode(
      String(credentials.refreshMode || config.refreshMode || 'new_only'),
    );
    this.refreshIntervalMinutes = this.parsePositiveInt(
      credentials.refreshIntervalMinutes || config.refreshIntervalMinutes,
      1440,
    );
  }

  /**
   * Initialize connection (called once per task)
   */
  public async initialize(): Promise<void> {
    try {
      const portCandidate = this.getCredentialWithManifestDefault('port');
      const parsedPort = Number(portCandidate);
      const port =
        Number.isFinite(parsedPort) && parsedPort >= 0 && parsedPort < 65536
          ? parsedPort
          : 21;

      await this.ftpClient.access({
        host: this.getCredential('host') as string,
        port,
        user: this.getCredential('username') as string,
        password: this.getCredential('password') as string,
        secure: this.secure,
      });

      if (this.logger) {
        this.logger.logWithContext(ftpLogs.connectedToServer, {
          module: 'FtpIntegration',
          method: 'initialize',
          userIntegrationId: this.userIntegrationId,
          host: this.getCredential('host'),
          port: this.getCredential('port'),
        });
      }
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          ftpLogs.failedToConnectToServer.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'FtpIntegration',
            method: 'initialize',
            userIntegrationId: this.userIntegrationId,
            errorMessage:
              error instanceof Error ? error.message : String(error),
          },
        );
      }
      throw error;
    }
  }

  /**
   * Validate credentials
   */
  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.initialize();

      // Try to list files in base location
      await this.ftpClient.list(this.baseLocation);

      if (this.logger) {
        this.logger.logWithContext(ftpLogs.authenticationValidated, {
          module: 'FtpIntegration',
          method: 'validateAuthentication',
          userIntegrationId: this.userIntegrationId,
        });
      }

      return true;
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          ftpLogs.authenticationValidationFailed.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'FtpIntegration',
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
   * Main task runner - routes to appropriate handler
   */
  public async runTask(task: FtpTask): Promise<FtpTaskResult> {
    if (this.logger) {
      this.logger.logWithContext(
        ftpLogs.runTaskReceived.replace({ taskType: task.type }),
        {
          module: 'FtpIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    if (task.type === 'start') {
      if (this.logger) {
        this.logger.logWithContext(ftpLogs.runTaskRoutedStart, {
          module: 'FtpIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      // "start" task initiates a fresh sync from the base location
      // Delegate to listDirectory with base location
      return await this.handleListDirectory(
        new FtpTask(
          'listDirectory',
          new FtpTaskPayload({
            path: this.normalizeDirectoryPath(this.baseLocation),
            depth: 0,
            visited: [this.normalizeDirectoryPath(this.baseLocation)],
          }),
        ),
      );
    } else if (task.type === 'listDirectory') {
      if (this.logger) {
        this.logger.logWithContext(ftpLogs.runTaskRoutedListDirectory, {
          module: 'FtpIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      return await this.handleListDirectory(task);
    } else if (task.type === 'downloadFile') {
      if (this.logger) {
        this.logger.logWithContext(ftpLogs.runTaskRoutedDownloadFile, {
          module: 'FtpIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      return await this.handleDownloadFile(task);
    }

    if (this.logger) {
      this.logger.warnWithContext(
        ftpLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'FtpIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    return new FtpTaskResult({ output: [], tasks: [] });
  }

  /**
   * Clean up (called after task completes)
   */
  public async shutdown(): Promise<void> {
    try {
      this.ftpClient.close();

      if (this.logger) {
        this.logger.logWithContext(ftpLogs.connectionClosed, {
          module: 'FtpIntegration',
          method: 'shutdown',
          userIntegrationId: this.userIntegrationId,
        });
      }
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          ftpLogs.errorClosingConnection.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'FtpIntegration',
            method: 'shutdown',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
    }
  }

  /**
   * Map a raw FTP file into the consistent BaseContent shape.
   */
  public toContent(raw: FtpRawFile): BaseContent {
    const body = raw.content || '';

    return {
      title: raw.filename,
      body,
      source: raw.path,
      metadata: {
        path: raw.path,
        size: raw.size,
        modifiedDate: raw.modifiedDate,
        mimeType: raw.mimeType,
        encoding: raw.encoding,
        diff: raw.diff,
      },
      identities: [], // no sender/recipient/participant concept for a file
    };
  }

  /**
   * Searchable text = title/body (base default) plus source (the file's
   * path), so files stay discoverable by location as they were before.
   *
   * CRITICAL: This method generates the searchableText field, which is REQUIRED by the polling contract.
   */
  public toSearchableText(content: BaseContent): string {
    return [super.toSearchableText(content), content.source]
      .filter(Boolean)
      .join(' ')
      .trim()
      .substring(0, 50000); // Limit to 50K characters to prevent excessive index size
  }

  // =============================================================================
  // Task Handlers
  // =============================================================================

  /**
   * Handler for listing files and directories in a given path
   */
  private async handleListDirectory(task: FtpTask): Promise<FtpTaskResult> {
    const output: FtpTaskOutput[] = [];
    const tasks: FtpTask[] = [];
    const { path } = task.payload;
    const depth = Number(task.payload.depth || 0);
    const visitedSet = new Set(
      (task.payload.visited || []).map((p) => this.normalizeDirectoryPath(p)),
    );

    if (this.logger) {
      this.logger.logWithContext(
        ftpLogs.handleListDirectoryStarted.replace({
          path: path ? this.normalizeDirectoryPath(path) : path,
          depth,
        }),
        {
          module: 'FtpIntegration',
          method: 'handleListDirectory',
          userIntegrationId: this.userIntegrationId,
          path: path ? this.normalizeDirectoryPath(path) : path,
          depth,
        },
      );
    }

    try {
      if (!path) {
        throw new Error('Path is required for listDirectory task');
      }

      const currentPath = this.normalizeDirectoryPath(path);
      visitedSet.add(currentPath);

      if (depth > this.maxDepth) {
        if (this.logger) {
          this.logger.logWithContext(
            ftpLogs.handleListDirectoryDepthExceeded.replace({
              depth,
              maxDepth: this.maxDepth,
            }),
            {
              module: 'FtpIntegration',
              method: 'handleListDirectory',
              userIntegrationId: this.userIntegrationId,
              path: currentPath,
              depth,
              maxDepth: this.maxDepth,
            },
          );
        }
        return new FtpTaskResult({ output, tasks });
      }

      // List items in directory
      const items = await this.ftpClient.list(currentPath);

      if (this.logger) {
        this.logger.logWithContext(
          ftpLogs.itemsListed.replace({
            itemCount: items.length,
            currentPath,
          }),
          {
            module: 'FtpIntegration',
            method: 'handleListDirectory',
            userIntegrationId: this.userIntegrationId,
            path: currentPath,
            itemCount: items.length,
          },
        );
      }

      // Separate files and directories
      const files = items.filter((item) => item.type === 1); // 1 = file
      const directories = items.filter((item) => item.type === 2); // 2 = directory

      // Detect files that previously had a saved row directly under this
      // directory but are no longer present in the current listing.
      // Nothing on the write side infers a delete from an id simply not
      // showing up again (see ContentReconciliationService) - it's only
      // ever triggered by an explicit `deleted: true` output, so this is
      // the one place that signal can come from for FTP. Deliberately
      // checked against ALL current files, not just text files - a file
      // whose extension changed (and so no longer passes isTextFile) still
      // exists on the server and must not be treated as deleted.
      const directoryPrefix = currentPath === '/' ? '/' : `${currentPath}/`;
      const knownIds = await this.getKnownExternalIds(directoryPrefix);
      const currentFilePaths = new Set(
        files.map((file) => this.normalizeFilePath(currentPath, file.name)),
      );
      let deletedCount = 0;
      for (const knownId of knownIds) {
        const relative = knownId.slice(directoryPrefix.length);
        // Only this directory's direct children - a nested path (one more
        // '/' in what's left after the prefix) belongs to a subdirectory's
        // own listDirectory task, not this one.
        if (relative.includes('/')) {
          continue;
        }
        if (!currentFilePaths.has(knownId)) {
          output.push(
            new FtpTaskOutput({ code: 200, id: knownId, deleted: true }),
          );
          deletedCount++;
        }
      }

      if (this.logger && deletedCount > 0) {
        this.logger.logWithContext(
          ftpLogs.deletedFilesDetected.replace({
            deletedCount,
            currentPath,
          }),
          {
            module: 'FtpIntegration',
            method: 'handleListDirectory',
            userIntegrationId: this.userIntegrationId,
            path: currentPath,
            deletedCount,
          },
        );
      }

      // Filter for text files based on user configuration
      // isTextFile() checks against allowedExtensions (if user specified fileTypes)
      // or against default UTF-8 readable extensions (if fileTypes not specified)
      const textFiles = files.filter((file) => this.isTextFile(file.name));

      if (this.logger) {
        this.logger.logWithContext(
          ftpLogs.textFilesFiltered.replace({
            textFileCount: textFiles.length,
            totalFileCount: files.length,
          }),
          {
            module: 'FtpIntegration',
            method: 'handleListDirectory',
            userIntegrationId: this.userIntegrationId,
            path: currentPath,
            totalFiles: files.length,
            textFiles: textFiles.length,
            allowedExtensions: this.allowedExtensions
              ? Array.from(this.allowedExtensions)
              : 'all',
          },
        );
      }

      // Build file paths for existence check
      const filePaths = textFiles.map((file) => {
        return this.normalizeFilePath(currentPath, file.name);
      });

      const existingStates = await this.getContentState(filePaths);

      if (this.logger) {
        const existingCount = filePaths.filter((pathValue) => {
          return existingStates.has(pathValue);
        }).length;
        this.logger.logWithContext(
          ftpLogs.existingFilesSummary.replace({
            existingCount,
            newCount: textFiles.length - existingCount,
          }),
          {
            module: 'FtpIntegration',
            method: 'handleListDirectory',
            userIntegrationId: this.userIntegrationId,
            path: currentPath,
            existingCount,
            newCount: textFiles.length - existingCount,
          },
        );
      }

      // Create download tasks based on refresh policy and file metadata changes
      let oversizedFilesSkipped = 0;
      const filesToDownload = textFiles.filter((file) => {
        const fullPath = this.normalizeFilePath(currentPath, file.name);
        if (typeof file.size === 'number' && file.size > this.maxFileBytes) {
          oversizedFilesSkipped += 1;
          return false;
        }
        const existingState = existingStates.get(fullPath);
        return this.shouldDownloadFile(existingState, file);
      });

      if (this.logger && oversizedFilesSkipped > 0) {
        this.logger.logWithContext(
          ftpLogs.oversizedFilesSkipped.replace({
            skippedCount: oversizedFilesSkipped,
            currentPath,
          }),
          {
            module: 'FtpIntegration',
            method: 'handleListDirectory',
            userIntegrationId: this.userIntegrationId,
            path: currentPath,
            skippedCount: oversizedFilesSkipped,
          },
        );
      }

      for (const file of filesToDownload) {
        tasks.push(
          new FtpTask(
            'downloadFile',
            new FtpTaskPayload({
              path: currentPath,
              filename: file.name,
            }),
          ),
        );
      }

      if (this.logger) {
        this.logger.logWithContext(
          ftpLogs.downloadTasksEnqueued.replace({
            taskCount: filesToDownload.length,
            currentPath,
          }),
          {
            module: 'FtpIntegration',
            method: 'handleListDirectory',
            userIntegrationId: this.userIntegrationId,
            path: currentPath,
            taskCount: filesToDownload.length,
          },
        );
      }

      // If recursive, create tasks for subdirectories
      if (this.recursive) {
        for (const dir of directories) {
          // Skip . and .. entries
          if (dir.name === '.' || dir.name === '..') continue;

          const subdirectoryPath = this.normalizeDirectoryPath(
            `${currentPath}/${dir.name}`,
          );
          if (visitedSet.has(subdirectoryPath)) {
            continue;
          }
          if (depth + 1 > this.maxDepth) {
            continue;
          }

          tasks.push(
            new FtpTask(
              'listDirectory',
              new FtpTaskPayload({
                path: subdirectoryPath,
                depth: depth + 1,
                visited: [...visitedSet, subdirectoryPath],
              }),
            ),
          );
        }

        if (this.logger && directories.length > 0) {
          this.logger.logWithContext(
            ftpLogs.subdirectoryTasksCreated.replace({
              subdirectoryCount: directories.length,
            }),
            {
              module: 'FtpIntegration',
              method: 'handleListDirectory',
              userIntegrationId: this.userIntegrationId,
              path: currentPath,
              subdirectoryCount: directories.length,
            },
          );
        }
      }
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          ftpLogs.errorListingDirectory.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'FtpIntegration',
            method: 'handleListDirectory',
            userIntegrationId: this.userIntegrationId,
            path: path ? this.normalizeDirectoryPath(path) : path,
            errorMessage:
              error instanceof Error ? error.message : String(error),
          },
        );
      }
      // Return empty result (don't fail the entire sync)
    }

    if (this.logger) {
      const resolvedPath = path ? this.normalizeDirectoryPath(path) : path;
      this.logger.logWithContext(
        ftpLogs.handleListDirectoryComplete.replace({
          currentPath: resolvedPath,
          outputCount: output.length,
          taskCount: tasks.length,
        }),
        {
          module: 'FtpIntegration',
          method: 'handleListDirectory',
          userIntegrationId: this.userIntegrationId,
          path: resolvedPath,
          outputCount: output.length,
          taskCount: tasks.length,
        },
      );
    }

    return new FtpTaskResult({ output, tasks });
  }

  /**
   * Handler for downloading a single file's content
   */
  private async handleDownloadFile(task: FtpTask): Promise<FtpTaskResult> {
    const output: FtpTaskOutput[] = [];
    const tasks: FtpTask[] = [];
    const { path, filename } = task.payload;

    if (!path || !filename) {
      if (this.logger) {
        this.logger.errorWithContext(
          ftpLogs.pathAndFilenameRequiredForDownloadFile,
          '',
          {
            module: 'FtpIntegration',
            method: 'handleDownloadFile',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return new FtpTaskResult({ output, tasks });
    }

    const normalizedDirectoryPath = this.normalizeDirectoryPath(path);
    const fullPath = this.normalizeFilePath(normalizedDirectoryPath, filename);

    if (this.logger) {
      this.logger.logWithContext(
        ftpLogs.handleDownloadFileStarted.replace({ fullPath }),
        {
          module: 'FtpIntegration',
          method: 'handleDownloadFile',
          userIntegrationId: this.userIntegrationId,
          fullPath,
        },
      );
    }

    try {
      const currentState = await this.getContentState([fullPath]);
      const previousState = currentState.get(fullPath);

      const fileList = await this.ftpClient.list(normalizedDirectoryPath);
      const fileInfo = fileList.find((f) => f.name === filename);
      const knownSize = Number(fileInfo?.size || 0);
      if (this.logger) {
        this.logger.logWithContext(
          ftpLogs.listReportedSize.replace({
            fullPath,
            reportedSize: fileInfo?.size,
            rawModifiedAt: fileInfo?.modifiedAt,
          }),
          {
            module: 'FtpIntegration',
            method: 'handleDownloadFile',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      if (knownSize > 0 && knownSize > this.maxFileBytes) {
        return new FtpTaskResult({ output, tasks });
      }

      // Download file as buffer. basic-ftp pipes the data socket into this
      // via stream.pipeline(), which requires a real Writable (it calls
      // .once() on it) - a plain { write, end } object fails with
      // "destination.once is not a function".
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      const destination = new Writable({
        write: (chunk: Buffer, _encoding, callback) => {
          totalBytes += chunk.length;
          if (totalBytes > this.maxFileBytes) {
            callback(new Error(`FTP_FILE_SIZE_LIMIT_EXCEEDED:${fullPath}`));
            return;
          }
          chunks.push(chunk);
          callback();
        },
      });
      await this.ftpClient.downloadTo(destination, fullPath);

      const buffer = Buffer.concat(chunks);

      if (this.logger) {
        this.logger.logWithContext(
          ftpLogs.downloadedFile.replace({ fullPath }),
          {
            module: 'FtpIntegration',
            method: 'handleDownloadFile',
            userIntegrationId: this.userIntegrationId,
            fullPath,
            size: buffer.length,
          },
        );
      }

      // Detect encoding and convert to text
      const encoding = this.detectEncoding(buffer);
      const textContent = this.bufferToText(buffer, encoding);
      const diff = this.computeDiffSummary(previousState?.content, textContent);

      // Build raw file data, then map it into the consistent content shape
      const raw: FtpRawFile = {
        filename: filename,
        path: fullPath,
        size: fileInfo?.size || buffer.length,
        modifiedDate: fileInfo?.modifiedAt || null,
        content: textContent,
        mimeType: this.getMimeType(filename),
        encoding: encoding,
        diff,
      };

      const content = this.toContent(raw);

      // Create output matching polling system contract
      output.push(
        new FtpTaskOutput({
          code: 200,
          id: fullPath, // Maps to DB externalId (used for idempotency)
          timestamp: fileInfo?.modifiedAt || null, // Maps to DB externalTimestamp
          content: content, // Maps to DB content (JSON)
          searchableText: this.toSearchableText(content), // Maps to DB searchableText (indexed)
        }),
      );
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          ftpLogs.errorDownloadingFile.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'FtpIntegration',
            method: 'handleDownloadFile',
            userIntegrationId: this.userIntegrationId,
            fullPath,
            errorMessage:
              error instanceof Error ? error.message : String(error),
          },
        );
      }

      // FTP integration intentionally emits no persisted output for failed downloads.
    }

    return new FtpTaskResult({ output, tasks });
  }

  // =============================================================================
  // Helper Methods
  // =============================================================================

  private normalizeDirectoryPath(pathValue: string): string {
    const trimmed = (pathValue || '/').trim();
    const collapsed = trimmed.replace(/\/+/g, '/');
    const prefixed = collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
    if (prefixed.length > 1 && prefixed.endsWith('/')) {
      return prefixed.slice(0, -1);
    }
    return prefixed || '/';
  }

  private normalizeFilePath(directoryPath: string, filename: string): string {
    const safeFilename = (filename || '').trim().replace(/^\/+/, '');
    const safeDirectory = this.normalizeDirectoryPath(directoryPath);
    return this.normalizeDirectoryPath(`${safeDirectory}/${safeFilename}`);
  }

  private parseRefreshMode(
    rawValue: string,
  ): 'new_only' | 'stale_only' | 'always' {
    const value = String(rawValue || '')
      .trim()
      .toLowerCase();
    if (value === 'always' || value === 'stale_only') {
      return value;
    }
    return 'new_only';
  }

  private parsePositiveInt(value: unknown, fallback: number): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return fallback;
    }
    return Math.max(1, Math.floor(parsed));
  }

  private shouldDownloadFile(
    existingState: ContentState | undefined,
    remoteFile: FileInfo,
  ): boolean {
    if (!existingState) {
      return true;
    }

    // Force re-sync: re-download every file this run lists, ignoring
    // refreshMode and the stored change signal.
    if (this.forceRefetch) {
      return true;
    }

    if (this.refreshMode === 'always') {
      return true;
    }

    if (this.hasRemoteChanged(existingState, remoteFile)) {
      return true;
    }

    if (this.refreshMode === 'new_only') {
      return false;
    }

    return this.isStateStale(existingState);
  }

  private isStateStale(existingState: ContentState): boolean {
    const sourceTimestamp =
      existingState.externalTimestamp || existingState.createdAt;
    if (!sourceTimestamp) {
      return true;
    }
    const ageMs = Date.now() - new Date(sourceTimestamp).getTime();
    return ageMs >= this.refreshIntervalMinutes * 60 * 1000;
  }

  private hasRemoteChanged(
    existingState: ContentState,
    remoteFile: FileInfo,
  ): boolean {
    // Previously-stored content's FTP-specific fields now live under `metadata`
    // (see BaseContent) instead of directly on `content`.
    const previousMetadata = contentStateMetadata(existingState);
    const previousSize = Number(previousMetadata.size || 0);
    const remoteSize = Number(remoteFile?.size || 0);

    if (previousSize > 0 && remoteSize > 0 && previousSize !== remoteSize) {
      return true;
    }

    const previousModified = previousMetadata.modifiedDate
      ? new Date(String(previousMetadata.modifiedDate)).getTime()
      : null;
    const remoteModified = remoteFile?.modifiedAt
      ? new Date(remoteFile.modifiedAt).getTime()
      : null;
    if (
      previousModified &&
      remoteModified &&
      previousModified !== remoteModified
    ) {
      return true;
    }

    return false;
  }

  private computeDiffSummary(
    previousContent: Record<string, unknown> | undefined,
    currentText: string,
  ): FtpRawFile['diff'] {
    // Previously-stored file text now lives at `content.body` instead of the
    // old `content.content` nesting.
    const previousText =
      typeof previousContent?.body === 'string' ? previousContent.body : '';

    const previousHash = this.hashText(previousText);
    const currentHash = this.hashText(currentText);

    if (!previousText) {
      return null;
    }

    if (previousHash === currentHash) {
      return {
        changed: false,
        previousHash,
        currentHash,
        addedLines: 0,
        removedLines: 0,
      };
    }

    const previousLines: Set<string> = new Set(previousText.split('\n'));
    const currentLines: Set<string> = new Set(currentText.split('\n'));

    let addedLines = 0;
    let removedLines = 0;

    for (const line of Array.from(currentLines)) {
      if (!previousLines.has(line)) {
        addedLines++;
      }
    }

    for (const line of Array.from(previousLines)) {
      if (!currentLines.has(line)) {
        removedLines++;
      }
    }

    return {
      changed: true,
      previousHash,
      currentHash,
      addedLines,
      removedLines,
    };
  }

  private hashText(value: string): string {
    return createHash('sha256')
      .update(value || '')
      .digest('hex');
  }

  /**
   * Parse user-provided file types string and normalize extensions
   *
   * Examples:
   * - Input: ".md,.txt" → Output: Set(['md', 'txt'])
   * - Input: "....md,txt,.json" → Output: Set(['md', 'txt', 'json'])
   * - Input: "" → Output: null (allow all)
   */
  private parseFileTypes(fileTypes?: string): Set<string> | null {
    // If no file types specified, allow all UTF-8 readable files
    if (!fileTypes || fileTypes.trim() === '') {
      return null;
    }

    // Split by comma and normalize each extension
    const extensions = fileTypes
      .split(',')
      .map((ext) => {
        // Trim whitespace
        let normalized = ext.trim();

        // Remove ALL periods
        normalized = normalized.replace(/\./g, '');

        // Convert to lowercase
        normalized = normalized.toLowerCase();

        return normalized;
      })
      .filter((ext) => ext.length > 0); // Remove empty strings

    // Return as Set for O(1) lookup
    return new Set(extensions);
  }

  /**
   * Determine if a file should be downloaded based on its extension
   */
  private isTextFile(filename: string): boolean {
    // Get and normalize extension (without period, lowercase)
    const ext = this.getFileExtension(filename).toLowerCase().replace('.', '');

    // If user specified file types, check against their list
    if (this.allowedExtensions !== null) {
      return this.allowedExtensions.has(ext);
    }

    // Otherwise, check against comprehensive list of UTF-8 readable text file extensions
    const defaultTextExtensions = [
      // Plain text and documentation
      'txt',
      'text',
      'md',
      'markdown',
      'mdx',
      'rst',
      'asciidoc',
      'adoc',

      // Subtitles and captions
      'srt',
      'sub',
      'vtt',
      'sbv',
      'ass',
      'ssa',

      // Data formats
      'csv',
      'tsv',
      'json',
      'jsonl',
      'ndjson',
      'xml',
      'yaml',
      'yml',
      'toml',

      // Configuration files
      'ini',
      'conf',
      'config',
      'cfg',
      'properties',
      'env',
      'envrc',

      // Web development
      'html',
      'htm',
      'xhtml',
      'css',
      'scss',
      'sass',
      'less',
      'js',
      'jsx',
      'ts',
      'tsx',
      'vue',
      'svelte',

      // Programming languages
      'py',
      'pyw',
      'pyi',
      'java',
      'c',
      'cpp',
      'cc',
      'cxx',
      'h',
      'hpp',
      'cs',
      'go',
      'rs',
      'rb',
      'php',
      'pl',
      'pm',
      'swift',
      'kt',
      'kts',
      'scala',
      'groovy',
      'lua',
      'r',
      'm',
      'mm',
      'dart',
      'ex',
      'exs',

      // Shell scripts
      'sh',
      'bash',
      'zsh',
      'fish',
      'csh',
      'tcsh',
      'ksh',
      'bat',
      'cmd',
      'ps1',

      // Database and query languages
      'sql',
      'psql',
      'mysql',
      'sqlite',
      'cql',
      'hql',

      // Markup and templates
      'svg',
      'mustache',
      'hbs',
      'handlebars',
      'ejs',
      'pug',
      'jade',
      'twig',
      'jinja',
      'jinja2',
      'liquid',

      // Documentation and notes
      'log',
      'readme',
      'changelog',
      'license',
      'authors',
      'contributors',

      // Other common text formats
      'diff',
      'patch',
      'dockerfile',
      'dockerignore',
      'gitignore',
      'editorconfig',
      'tfvars',
      'tf',
      'hcl',
      'proto',
      'graphql',
      'gql',
      'prisma',
      'makefile',
      'cmake',
      'gradle',
      'maven',
      'pom',
    ];

    return defaultTextExtensions.includes(ext);
  }

  /**
   * Get file extension from filename
   */
  private getFileExtension(filename: string): string {
    const lastDot = filename.lastIndexOf('.');
    return lastDot === -1 ? '' : filename.substring(lastDot);
  }

  /**
   * Detect character encoding from buffer
   */
  private detectEncoding(buffer: Buffer): string {
    // Simple heuristic: check for UTF-8 BOM or assume UTF-8
    if (
      buffer.length >= 3 &&
      buffer[0] === 0xef &&
      buffer[1] === 0xbb &&
      buffer[2] === 0xbf
    ) {
      return 'utf-8';
    }

    // Default to UTF-8
    return 'utf-8';
  }

  /**
   * Convert buffer to text using detected encoding
   */
  private bufferToText(buffer: Buffer, encoding: string): string {
    try {
      return buffer.toString(encoding as BufferEncoding);
    } catch (error) {
      // Fallback to UTF-8 if encoding fails
      return buffer.toString('utf-8');
    }
  }

  /**
   * Get MIME type from file extension
   */
  private getMimeType(filename: string): string {
    const ext = this.getFileExtension(filename).toLowerCase();
    const mimeTypes: Record<string, string> = {
      // Plain text and documentation
      '.txt': 'text/plain',
      '.text': 'text/plain',
      '.md': 'text/markdown',
      '.markdown': 'text/markdown',
      '.rst': 'text/x-rst',

      // Subtitles
      '.srt': 'text/srt',
      '.vtt': 'text/vtt',
      '.sub': 'text/plain',

      // Data formats
      '.csv': 'text/csv',
      '.tsv': 'text/tab-separated-values',
      '.json': 'application/json',
      '.jsonl': 'application/jsonlines',
      '.xml': 'application/xml',
      '.yaml': 'application/yaml',
      '.yml': 'application/yaml',
      '.toml': 'application/toml',

      // Configuration
      '.ini': 'text/plain',
      '.conf': 'text/plain',
      '.config': 'text/plain',
      '.cfg': 'text/plain',
      '.properties': 'text/plain',
      '.env': 'text/plain',

      // Web
      '.html': 'text/html',
      '.htm': 'text/html',
      '.css': 'text/css',
      '.js': 'text/javascript',
      '.jsx': 'text/javascript',
      '.ts': 'text/typescript',
      '.tsx': 'text/typescript',

      // Programming languages
      '.py': 'text/x-python',
      '.java': 'text/x-java',
      '.c': 'text/x-c',
      '.cpp': 'text/x-c++',
      '.h': 'text/x-c',
      '.cs': 'text/x-csharp',
      '.go': 'text/x-go',
      '.rs': 'text/x-rust',
      '.rb': 'text/x-ruby',
      '.php': 'text/x-php',

      // Shell scripts
      '.sh': 'text/x-shellscript',
      '.bash': 'text/x-shellscript',
      '.bat': 'text/x-batch',
      '.ps1': 'text/x-powershell',

      // Database
      '.sql': 'application/sql',

      // Logs
      '.log': 'text/plain',

      // Other
      '.svg': 'image/svg+xml',
      '.diff': 'text/x-diff',
      '.patch': 'text/x-patch',
    };

    return mimeTypes[ext] || 'text/plain';
  }
}

// =============================================================================
// Registration
// =============================================================================

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: FtpIntegration,
  };
};
