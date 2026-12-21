import manifest from '../manifest.json';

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
  IdentityRole,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  reservedCredential,
} from '../../_base/main';
import { ApiError } from '../../_base/http';
import {
  authorizationUrl,
  exchangeCode,
  OAuthClient,
  tokenCredentials,
} from '../../_base/oauth';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { extractFileText } from '../../../common/file-text/extract-file-text';
import { FileTextFailure } from '../../../common/file-text/file-text.error';
import {
  documentFormat,
  isReadableFilename,
} from '../../../common/file-text/file-types';
import {
  downloadFile,
  DriveFile,
  DriveUser,
  exportFile,
  getChangeToken,
  getFile,
  GOOGLE_DRIVE,
  listChanges,
  listFiles,
  listSharedDriveIds,
  MY_DRIVE,
} from './drive-api';
import { googleDriveLogs } from './google-drive.log';

const MAX_FILE_BYTES = 25 * 1024 * 1024;

// Changes don't mention the files inside a folder that was trashed, restored
// or shared, so every file is listed again this often to catch those
const FULL_LIST_INTERVAL_MS = 24 * 60 * 60 * 1000;

// Google's own formats have no file to download. Each is converted to one we
// can read. Forms, drawings and the rest have no useful text.
const EXPORT_FORMATS: Record<string, { mimeType: string; extension: string }> =
  {
    'application/vnd.google-apps.document': {
      mimeType: 'text/plain',
      extension: 'txt',
    },
    'application/vnd.google-apps.presentation': {
      mimeType: 'text/plain',
      extension: 'txt',
    },
    'application/vnd.google-apps.spreadsheet': {
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      extension: 'xlsx',
    },
  };

export type GoogleDriveTaskType =
  'start' | 'listFiles' | 'listChanges' | 'removeMissingFiles' | 'downloadFile';

export interface GoogleDriveTaskPayload {
  drive?: string; // MY_DRIVE or a shared drive's id
  pageToken?: string;
  // listFiles: where changes start once every file is listed
  changeToken?: string;
  fileId?: string;
}

export class GoogleDriveTask extends BaseTask<GoogleDriveTaskPayload> {
  type: GoogleDriveTaskType;

  constructor(type: GoogleDriveTaskType, payload: GoogleDriveTaskPayload = {}) {
    super({ type, payload });
    this.type = type;
  }
}

/** Kept in sync_state per drive, under `drive:<drive>`. */
interface DriveState {
  changeToken: string;
  listedAt: string; // When every file was last listed
}

export class GoogleDriveTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: GoogleDriveTask[];
  syncState?: Record<string, DriveState | null>;

  constructor(config: Partial<GoogleDriveTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export interface GoogleDriveRawFile {
  file: DriveFile;
  text: string;
  textFailure: FileTextFailure | null; // Why the text couldn't be read
  textTruncated: boolean;
}

export class GoogleDriveIntegration extends BaseIntegration {
  private client: OAuthClient;
  private syncState: Record<string, unknown>;

  static generateAuthorizationUrl(
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ): string {
    return authorizationUrl(
      GOOGLE_DRIVE,
      redirectUri,
      state,
      integrationConfig,
    );
  }

  static exchangeCodeForTokens(
    code: string,
    redirectUri: string,
    integrationConfig?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return exchangeCode(GOOGLE_DRIVE, code, redirectUri, integrationConfig);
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
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      integrationManifest,
      knownExternalIdsReader,
    );
    this.client = new OAuthClient(
      GOOGLE_DRIVE,
      credentials,
      credentialService,
      userIntegrationId,
    );
    this.syncState = reservedCredential(credentials, '__syncState');
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await getChangeToken(this.client, MY_DRIVE);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        googleDriveLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: GoogleDriveTask): Promise<GoogleDriveTaskResult> {
    this.logger?.logWithContext(
      googleDriveLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    const { drive, pageToken, changeToken, fileId } = task.payload;

    switch (task.type) {
      case 'start':
        return this.start();
      case 'listFiles':
        return this.listFiles(drive, changeToken, pageToken);
      case 'listChanges':
        return this.listChanges(drive, pageToken);
      case 'removeMissingFiles':
        return this.removeMissingFiles(drive);
      case 'downloadFile':
        return this.downloadFile(drive, fileId);
      default:
        this.logger?.warnWithContext(
          googleDriveLogs.taskTypeUnknown.replace({ taskType: task.type }),
          this.logContext('runTask'),
        );
        return new GoogleDriveTaskResult();
    }
  }

  public toContent(raw: GoogleDriveRawFile): BaseContent {
    const { file } = raw;
    return {
      title: file.name,
      body: raw.text,
      source: file.webViewLink || `https://drive.google.com/open?id=${file.id}`,
      metadata: {
        fileId: file.id,
        mimeType: file.mimeType,
        size: Number(file.size || 0),
        modifiedDate: file.modifiedTime,
        textFailure: raw.textFailure,
        textTruncated: raw.textTruncated,
      },
      identities: [
        ...(file.owners ?? []).flatMap((owner) => {
          return identitiesOf(owner, 'organizer');
        }),
        ...identitiesOf(file.lastModifyingUser, 'participant'),
      ],
    };
  }

  /** One task per drive: list everything, or only what changed. */
  private async start(): Promise<GoogleDriveTaskResult> {
    const drives = [MY_DRIVE, ...(await listSharedDriveIds(this.client))];
    const tasks: GoogleDriveTask[] = [];
    for (const drive of drives) {
      const state = this.stateOf(drive);
      const age = Date.now() - new Date(state?.listedAt ?? 0).getTime();
      tasks.push(
        state && age < FULL_LIST_INTERVAL_MS && !this.forceRefetch
          ? new GoogleDriveTask('listChanges', {
              drive,
              pageToken: state.changeToken,
            })
          : await this.listEverythingTask(drive),
      );
    }

    // Shared drives that were deleted, or that the user was removed from
    const goneDrives = Object.keys(this.syncState)
      .filter((key) => {
        return key.startsWith('drive:') && this.syncState[key];
      })
      .map((key) => {
        return key.slice('drive:'.length);
      })
      .filter((drive) => {
        return !drives.includes(drive);
      });
    const output: BaseTaskOutput[] = [];
    const syncState: Record<string, null> = {};
    for (const drive of goneDrives) {
      const ids = await this.getKnownExternalIds(externalId(drive, ''));
      output.push(...deletions(ids));
      syncState[`drive:${drive}`] = null;
    }

    return new GoogleDriveTaskResult({ output, tasks, syncState });
  }

  private async listFiles(
    drive: string,
    changeToken: string,
    pageToken?: string,
  ): Promise<GoogleDriveTaskResult> {
    const page = await listFiles(this.client, drive, pageToken);
    const tasks = await this.downloadTasks(drive, page.files);
    this.logger?.logWithContext(
      googleDriveLogs.filesListed.replace({
        fileCount: page.files.length,
        drive,
        downloadCount: tasks.length,
      }),
      this.logContext('listFiles'),
    );

    if (page.nextPageToken) {
      tasks.push(
        new GoogleDriveTask('listFiles', {
          drive,
          changeToken,
          pageToken: page.nextPageToken,
        }),
      );
      return new GoogleDriveTaskResult({ tasks });
    }

    tasks.push(new GoogleDriveTask('removeMissingFiles', { drive }));
    return new GoogleDriveTaskResult({
      tasks,
      syncState: {
        [`drive:${drive}`]: { changeToken, listedAt: new Date().toISOString() },
      },
    });
  }

  private async listChanges(
    drive: string,
    pageToken: string,
  ): Promise<GoogleDriveTaskResult> {
    const page = await listChanges(this.client, drive, pageToken);
    if (!page) {
      this.logger?.warnWithContext(
        googleDriveLogs.changesExpired.replace({ drive }),
        this.logContext('listChanges'),
      );
      return new GoogleDriveTaskResult({
        tasks: [await this.listEverythingTask(drive)],
        syncState: { [`drive:${drive}`]: null },
      });
    }

    const goneIds: string[] = [];
    const changedFiles: DriveFile[] = [];
    for (const change of page.changes) {
      if (change.removed || change.file?.trashed) {
        goneIds.push(change.fileId);
      } else if (change.file) {
        changedFiles.push(change.file);
      }
    }
    const tasks = await this.downloadTasks(drive, changedFiles);
    this.logger?.logWithContext(
      googleDriveLogs.changesListed.replace({
        changeCount: page.changes.length,
        drive,
        downloadCount: tasks.length,
        deletedCount: goneIds.length,
      }),
      this.logContext('listChanges'),
    );

    if (page.nextPageToken) {
      tasks.push(
        new GoogleDriveTask('listChanges', {
          drive,
          pageToken: page.nextPageToken,
        }),
      );
    }
    const listedAt = this.stateOf(drive)?.listedAt;
    return new GoogleDriveTaskResult({
      output: deletions(
        goneIds.filter(Boolean).map((id) => {
          return externalId(drive, id);
        }),
      ),
      tasks,
      ...(page.newStartPageToken && listedAt
        ? {
            syncState: {
              [`drive:${drive}`]: {
                changeToken: page.newStartPageToken,
                listedAt,
              },
            },
          }
        : {}),
    });
  }

  /** Removes saved files that aren't in the drive any more. */
  private async removeMissingFiles(
    drive: string,
  ): Promise<GoogleDriveTaskResult> {
    const missingIds = await this.getKnownExternalIds(externalId(drive, ''));
    let pageToken: string | undefined;
    do {
      const page = await listFiles(this.client, drive, pageToken);
      if (page.incompleteSearch) {
        this.logger?.warnWithContext(
          googleDriveLogs.removalSkipped.replace({ drive }),
          this.logContext('removeMissingFiles'),
        );
        return new GoogleDriveTaskResult();
      }
      page.files.forEach((file) => {
        missingIds.delete(externalId(drive, file.id));
      });
      pageToken = page.nextPageToken;
    } while (pageToken && missingIds.size > 0);

    if (missingIds.size > 0) {
      this.logger?.logWithContext(
        googleDriveLogs.missingFilesRemoved.replace({
          deletedCount: missingIds.size,
          drive,
        }),
        this.logContext('removeMissingFiles'),
      );
    }
    return new GoogleDriveTaskResult({ output: deletions(missingIds) });
  }

  private async downloadFile(
    drive: string,
    fileId: string,
  ): Promise<GoogleDriveTaskResult> {
    const id = externalId(drive, fileId);
    const file = await getFile(this.client, fileId);
    if (!file || file.trashed) {
      return new GoogleDriveTaskResult({ output: deletions([id]) });
    }

    const extracted = await this.readText(file);
    const textFailure = extracted.ok === false ? extracted.reason : null;
    if (textFailure) {
      this.logger?.warnWithContext(
        googleDriveLogs.fileTextNotRead.replace({
          fileId,
          reason: textFailure,
        }),
        this.logContext('downloadFile'),
      );
    }
    // Without its text a file is still findable by name
    const content = this.toContent({
      file,
      text: extracted.ok ? extracted.text : '',
      textFailure,
      textTruncated: extracted.ok && extracted.truncated,
    });
    return new GoogleDriveTaskResult({
      output: [
        new BaseTaskOutput({
          code: 200,
          id,
          timestamp: new Date(file.modifiedTime),
          content,
          searchableText: this.toSearchableText(content),
        }),
      ],
    });
  }

  private async readText(file: DriveFile): ReturnType<typeof extractFileText> {
    if (Number(file.size || 0) > MAX_FILE_BYTES) {
      return { ok: false, reason: 'too-large' };
    }
    const exportFormat = EXPORT_FORMATS[file.mimeType];
    try {
      if (exportFormat) {
        const { mimeType, extension } = exportFormat;
        return await extractFileText({
          bytes: await exportFile(this.client, file.id, mimeType),
          filename: `export.${extension}`,
          mimeType,
          maxBytes: MAX_FILE_BYTES,
        });
      }
      return await extractFileText({
        bytes: await downloadFile(this.client, file.id),
        filename: file.name,
        mimeType: file.mimeType,
        maxBytes: MAX_FILE_BYTES,
      });
    } catch (error) {
      // The owner doesn't allow downloads, or Google won't convert a file
      // this large. Trying again can't help.
      if (
        error instanceof ApiError &&
        error.status === 403 &&
        !error.retryable
      ) {
        const tooLarge = error.message.includes('exportSizeLimitExceeded');
        return { ok: false, reason: tooLarge ? 'too-large' : 'unsupported' };
      }
      throw error;
    }
  }

  /** Tasks for the files we can read and don't have this version of. */
  private async downloadTasks(
    drive: string,
    files: DriveFile[],
  ): Promise<GoogleDriveTask[]> {
    const readable = files.filter(canRead);
    const savedStates = await this.getContentState(
      readable.map((file) => {
        return externalId(drive, file.id);
      }),
    );
    return readable
      .filter((file) => {
        const saved = savedStates.get(externalId(drive, file.id));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).modifiedDate !== file.modifiedTime
        );
      })
      .map((file) => {
        return new GoogleDriveTask('downloadFile', { drive, fileId: file.id });
      });
  }

  /**
   * The change token is read before listing, so a file that changes while
   * the list is being read isn't missed.
   */
  private async listEverythingTask(drive: string): Promise<GoogleDriveTask> {
    return new GoogleDriveTask('listFiles', {
      drive,
      changeToken: await getChangeToken(this.client, drive),
    });
  }

  private stateOf(drive: string): DriveState | null {
    return (this.syncState[`drive:${drive}`] as DriveState) || null;
  }

  private logContext(method: string) {
    return {
      module: GoogleDriveIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function externalId(drive: string, fileId: string): string {
  return `google-drive:${drive}:${fileId}`;
}

function deletions(ids: Iterable<string>): BaseTaskOutput[] {
  return [...ids].map((id) => {
    return new BaseTaskOutput({ code: 200, id, deleted: true });
  });
}

function canRead(file: DriveFile): boolean {
  return (
    file.mimeType in EXPORT_FORMATS ||
    Boolean(documentFormat(file.name, file.mimeType)) ||
    isReadableFilename(file.name)
  );
}

function identitiesOf(
  user: DriveUser | undefined,
  role: IdentityRole,
): Identity[] {
  return [user?.emailAddress, user?.displayName]
    .filter(Boolean)
    .map((value) => {
      return { value: value.toLowerCase(), role };
    });
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: GoogleDriveIntegration,
  };
};
