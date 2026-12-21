import manifest from '../manifest.json';
import { Client, FileType } from 'basic-ftp';
import { Writable } from 'stream';

import {
  BaseAuthCredentials,
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
} from '../../_base/main';
import {
  errorMessage,
  FileServerDownload,
  FileServerEntry,
  FileServerIntegration,
  joinPath,
} from '../../_base/file-server';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { ftpLogs } from './ftp.log';

export {
  FileServerTask as FtpTask,
  FileServerTaskPayload as FtpTaskPayload,
} from '../../_base/file-server';

const DEFAULT_MAX_FILE_BYTES = manifest.credentials.maxFileBytes.default;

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
      : DEFAULT_MAX_FILE_BYTES;
    this.refreshMode = String(credentials.refreshMode || 'new_only');
    this.refreshIntervalMinutes = Number.isFinite(
      Number(credentials.refreshIntervalMinutes),
    )
      ? Number(credentials.refreshIntervalMinutes)
      : 1440;
  }
}

/** Walking the folders and reading the files is FileServerIntegration's job. */
export class FtpIntegration extends FileServerIntegration {
  private ftpClient: Client;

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
    this.ftpClient = new Client();
  }

  /** Called once per task, so every task has its own connection. */
  public async initialize(): Promise<void> {
    const context = this.logContext('initialize');
    try {
      const port = Number(this.getCredentialWithManifestDefault('port'));
      await this.ftpClient.access({
        host: this.getCredential('host') as string,
        port: port >= 0 && port < 65536 ? port : 21,
        user: this.getCredential('username') as string,
        password: this.getCredential('password') as string,
        secure: String(this.getCredential('secure')) === 'true',
      });
      this.logger?.logWithContext(ftpLogs.connectedToServer, context);
    } catch (error) {
      this.logError(
        ftpLogs.failedToConnectToServer.replace({ error: errorMessage(error) }),
        error,
        context,
      );
      throw error;
    }
  }

  public async validateAuthentication(): Promise<boolean> {
    const context = this.logContext('validateAuthentication');
    try {
      await this.initialize();
      await this.ftpClient.list(this.baseLocation);
      this.logger?.logWithContext(ftpLogs.authenticationValidated, context);
      return true;
    } catch (error) {
      this.logError(
        ftpLogs.authenticationValidationFailed.replace({
          error: errorMessage(error),
        }),
        error,
        context,
      );
      return false;
    }
  }

  public async shutdown(): Promise<void> {
    const context = this.logContext('shutdown');
    try {
      this.ftpClient.close();
      this.logger?.logWithContext(ftpLogs.connectionClosed, context);
    } catch (error) {
      this.logError(
        ftpLogs.errorClosingConnection.replace({ error: errorMessage(error) }),
        error,
        context,
      );
    }
  }

  protected async listEntries(path: string): Promise<FileServerEntry[]> {
    const items = await this.ftpClient.list(path);
    return items.map((item) => {
      return {
        name: item.name,
        type: entryType(item.type),
        size: item.size,
        modifiedAt: item.modifiedAt,
      };
    });
  }

  protected async downloadFile(
    directory: string,
    filename: string,
    maxBytes: number,
  ): Promise<FileServerDownload | null> {
    const entries = await this.listEntries(directory);
    const entry = entries.find((candidate) => {
      return candidate.name === filename;
    });
    if (entry?.size > maxBytes) {
      return null;
    }

    const path = joinPath(directory, filename);
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    // basic-ftp needs a real Writable: it pipes the data connection into it
    const destination = new Writable({
      write: (chunk: Buffer, _encoding, callback) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          callback(new Error(`FTP_FILE_SIZE_LIMIT_EXCEEDED:${path}`));
          return;
        }
        chunks.push(chunk);
        callback();
      },
    });
    await this.ftpClient.downloadTo(destination, path);

    return {
      bytes: Buffer.concat(chunks),
      size: entry?.size,
      modifiedAt: entry?.modifiedAt,
    };
  }
}

function entryType(type: FileType): FileServerEntry['type'] {
  if (type === FileType.File) {
    return 'file';
  }
  return type === FileType.Directory ? 'directory' : 'other';
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: FtpIntegration,
  };
};
