import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationAvailability,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  stringValue,
} from '../../_base/main';
import {
  errorMessage,
  FileServerDownload,
  FileServerEntry,
  FileServerIntegration,
} from '../../_base/file-server';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import {
  downloadFile,
  isSmbClientInstalled,
  listDirectory,
  SmbConnection,
} from './smb-client';
import { smbLogs } from './smb.log';

export {
  FileServerTask as SmbTask,
  FileServerTaskPayload as SmbTaskPayload,
} from '../../_base/file-server';

/** Walking the folders and reading the files is FileServerIntegration's job. */
export class SmbIntegration extends FileServerIntegration {
  private connection: SmbConnection;

  static async checkAvailability(): Promise<IntegrationAvailability> {
    if (await isSmbClientInstalled()) {
      return { available: true };
    }
    return {
      available: false,
      title: "smbclient isn't installed",
      message:
        'Yew Search uses it to read network shares. The Docker image includes it. When you run the backend yourself, install the smbclient package on that machine.',
    };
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
    this.connection = {
      host: this.trimmedCredential('host'),
      port: Number(this.getCredentialWithManifestDefault('port')) || 445,
      // People paste \\server\share or /share here
      share: this.trimmedCredential('share').replace(/^[\\/]+|[\\/]+$/g, ''),
      username: this.trimmedCredential('username'),
      password: stringValue(credentials.password) ?? '',
      domain: this.trimmedCredential('domain'),
    };
  }

  public async validateAuthentication(): Promise<boolean> {
    const context = this.logContext('validateAuthentication');
    try {
      await listDirectory(this.connection, this.baseLocation);
      this.logger?.logWithContext(smbLogs.authenticationValidated, context);
      return true;
    } catch (error) {
      this.logError(
        smbLogs.authenticationValidationFailed.replace({
          error: errorMessage(error),
        }),
        error,
        context,
      );
      return false;
    }
  }

  protected listEntries(path: string): Promise<FileServerEntry[]> {
    return listDirectory(this.connection, path);
  }

  protected downloadFile(
    directory: string,
    filename: string,
    maxBytes: number,
  ): Promise<FileServerDownload | null> {
    return downloadFile(this.connection, directory, filename, maxBytes);
  }

  protected sourceOf(path: string): string {
    return `smb://${this.connection.host}/${this.connection.share}${path}`;
  }

  private trimmedCredential(key: string): string {
    return (stringValue(this.getCredential(key)) ?? '').trim();
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: SmbIntegration,
  };
};
