import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
} from '../../_base/main';
import { ApiError } from '../../_base/http';
import {
  errorMessage,
  FileServerDownload,
  FileServerEntry,
  FileServerIntegration,
  FileServerUnavailableError,
  joinPath,
} from '../../_base/file-server';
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
import { downloadFile, DROPBOX, listFolder, readAccount } from './dropbox-api';
import { dropboxLogs } from './dropbox.log';

export {
  FileServerTask as DropboxTask,
  FileServerTaskPayload as DropboxTaskPayload,
} from '../../_base/file-server';

/** Walking the folders and reading the files is FileServerIntegration's job. */
export class DropboxIntegration extends FileServerIntegration {
  private client: OAuthClient;

  static generateAuthorizationUrl(
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ): string {
    return authorizationUrl(DROPBOX, redirectUri, state, integrationConfig);
  }

  static exchangeCodeForTokens(
    code: string,
    redirectUri: string,
    integrationConfig?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return exchangeCode(DROPBOX, code, redirectUri, integrationConfig);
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
      integrationManifest ?? (manifest as IntegrationManifest),
      knownExternalIdsReader,
    );
    this.client = new OAuthClient(
      DROPBOX,
      credentials,
      credentialService,
      userIntegrationId,
    );
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await readAccount(this.client);
      return true;
    } catch (error) {
      this.logError(
        dropboxLogs.authenticationValidationFailed.replace({
          error: errorMessage(error),
        }),
        error,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  protected async listEntries(path: string): Promise<FileServerEntry[]> {
    const entries = await this.dropbox(() => {
      return listFolder(this.client, dropboxPath(path));
    });
    return entries
      .filter((entry) => {
        // Paper docs can't be downloaded, only exported
        return entry['.tag'] === 'folder' || entry.is_downloadable !== false;
      })
      .map((entry) => {
        if (entry['.tag'] === 'folder') {
          return { name: entry.name, type: 'directory' as const };
        }
        return {
          name: entry.name,
          type: 'file' as const,
          size: entry.size,
          modifiedAt: entry.server_modified
            ? new Date(entry.server_modified)
            : undefined,
        };
      });
  }

  protected downloadFile(
    directory: string,
    filename: string,
    maxBytes: number,
  ): Promise<FileServerDownload | null> {
    return this.dropbox(() => {
      return downloadFile(this.client, joinPath(directory, filename), maxBytes);
    });
  }

  /** Opens the file's preview on dropbox.com. */
  protected sourceOf(path: string): string {
    const slash = path.lastIndexOf('/');
    const folder = path.slice(0, slash).split('/').map(encodeURIComponent);
    const name = encodeURIComponent(path.slice(slash + 1));
    return `https://www.dropbox.com/home${folder.join('/')}?preview=${name}`;
  }

  /**
   * A refused login or a rate limit fails the whole sync, instead of
   * skipping one folder or file. The poller still sees the status, so it asks
   * to sign in again, or waits and retries.
   */
  private async dropbox<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      const isRateLimit = error instanceof ApiError && error.status === 429;
      if (
        error instanceof ApiError &&
        (error.status === 401 || isRateLimit || error.retryable)
      ) {
        throw Object.assign(new FileServerUnavailableError(error.message), {
          status: error.status,
          retryable: error.retryable || isRateLimit,
          response: error.response,
        });
      }
      throw error;
    }
  }
}

/** Dropbox calls its root `''`, and wants no slash at the end. */
function dropboxPath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' || trimmed === '/' ? '' : trimmed;
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: DropboxIntegration,
  };
};
