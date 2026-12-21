import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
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
import { S3Client } from './s3-client';
import { s3Logs } from './s3.log';

export {
  FileServerTask as S3Task,
  FileServerTaskPayload as S3TaskPayload,
} from '../../_base/file-server';

/**
 * S3 has keys, not folders. A slash in a key is treated as a folder, which is
 * how the AWS console shows them too.
 */
export class S3Integration extends FileServerIntegration {
  private client: S3Client;
  private bucket: string;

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
    const text = (name: string) => {
      return (stringValue(credentials[name]) ?? '').trim();
    };
    const endpoint = text('endpoint');
    this.bucket = text('bucket')
      .replace(/^s3:\/\//, '')
      .replace(/\/+$/, '');
    this.client = new S3Client({
      bucket: this.bucket,
      accessKeyId: text('accessKeyId'),
      secretAccessKey: stringValue(credentials.secretAccessKey) ?? '',
      region: text('region'),
      endpoint:
        endpoint && !/^https?:\/\//i.test(endpoint)
          ? `https://${endpoint}`
          : endpoint,
    });
  }

  public async validateAuthentication(): Promise<boolean> {
    const context = this.logContext('validateAuthentication');
    try {
      await this.listEntries(this.baseLocation);
      return true;
    } catch (error) {
      this.logError(
        s3Logs.authenticationValidationFailed.replace({
          error: errorMessage(error),
        }),
        error,
        context,
      );
      return false;
    }
  }

  protected async listEntries(path: string): Promise<FileServerEntry[]> {
    const prefix = toPrefix(path);
    const listing = await this.client.list(prefix);
    return [
      ...listing.prefixes.map((folder) => {
        return {
          name: folder.slice(prefix.length).replace(/\/$/, ''),
          type: 'directory' as const,
        };
      }),
      ...listing.objects
        // The empty object some tools make to show a folder
        .filter(({ key }) => {
          return key !== prefix;
        })
        .map((object) => {
          return {
            name: object.key.slice(prefix.length),
            type: 'file' as const,
            size: object.size,
            modifiedAt: object.lastModified,
          };
        }),
    ].filter((entry) => {
      return entry.name !== '';
    });
  }

  protected async downloadFile(
    directory: string,
    filename: string,
    maxBytes: number,
  ): Promise<FileServerDownload | null> {
    const download = await this.client.download(
      `${toPrefix(directory)}${filename}`,
      maxBytes,
    );
    return (
      download && { bytes: download.bytes, modifiedAt: download.lastModified }
    );
  }

  protected sourceOf(path: string): string {
    return `s3://${this.bucket}${path}`;
  }
}

/** `/reports` becomes `reports/`, and `/` the whole bucket. */
function toPrefix(path: string): string {
  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return trimmed ? `${trimmed}/` : '';
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: S3Integration,
  };
};
