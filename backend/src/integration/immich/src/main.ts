import { createHash } from 'crypto';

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
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  stringValue,
} from '../../_base/main';
import { ApiClient, normalizeBaseUrl } from '../../_base/http';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { immichLogs } from './immich.log';

const ID_PREFIX = 'immich:';
// The most Immich returns at once
const PAGE_SIZE = 1000;
const TITLE_LENGTH = 100;

export type ImmichTaskType = 'start' | 'listAssets';

export interface ImmichTaskPayload {
  page?: number;
  // Ids with a caption on the pages before, to find the ones that lost theirs
  captioned?: string[];
}

export class ImmichTask extends BaseTask<ImmichTaskPayload> {
  type: ImmichTaskType;

  constructor(type: ImmichTaskType, payload: ImmichTaskPayload = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class ImmichTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: ImmichTask[];

  constructor(config: Partial<ImmichTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
  }
}

export interface ImmichAsset {
  id: string;
  type: 'IMAGE' | 'VIDEO' | string;
  originalFileName: string;
  fileCreatedAt: string;
  localDateTime?: string;
  isTrashed?: boolean;
  exifInfo?: {
    description?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
  } | null;
  people?: { name?: string }[];
}

interface SearchPage {
  assets: { items: ImmichAsset[]; nextPage: string | null };
}

/**
 * Indexes only photos and videos with a caption (Immich's "description"), the
 * text someone wrote about them. Every sync lists the whole library, because
 * Immich doesn't say when only a caption changed.
 */
export class ImmichIntegration extends BaseIntegration {
  private client: ApiClient;
  private serverUrl: string;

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
    this.serverUrl = normalizeBaseUrl(stringValue(credentials.serverUrl) ?? '');
    this.client = new ApiClient('Immich', `${this.serverUrl}/api`, {
      'x-api-key': (stringValue(credentials.apiKey) ?? '').trim(),
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.client.getJson('/users/me');
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        immichLogs.authenticationValidationFailed.replace({ error: message }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: ImmichTask): Promise<ImmichTaskResult> {
    this.logger?.logWithContext(
      immichLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.listAssets(1, []);
    }
    if (task.type === 'listAssets') {
      return this.listAssets(
        task.payload.page ?? 1,
        task.payload.captioned ?? [],
      );
    }
    this.logger?.warnWithContext(
      immichLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new ImmichTaskResult();
  }

  public toContent(asset: ImmichAsset): BaseContent {
    const caption = (asset.exifInfo?.description ?? '').trim();
    const place = [
      asset.exifInfo?.city,
      asset.exifInfo?.state,
      asset.exifInfo?.country,
    ]
      .filter(Boolean)
      .join(', ');
    const people = (asset.people ?? [])
      .map(({ name }) => {
        return name;
      })
      .filter(Boolean);
    const firstLine = caption.split('\n')[0];

    return {
      title:
        firstLine.length > TITLE_LENGTH
          ? `${firstLine.slice(0, TITLE_LENGTH - 1)}…`
          : firstLine,
      body: [
        caption,
        place ? `Taken in ${place}` : '',
        people.length > 0 ? `With ${people.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      source: `${this.serverUrl}/photos/${asset.id}`,
      metadata: {
        assetId: asset.id,
        fileName: asset.originalFileName,
        isVideo: asset.type === 'VIDEO',
        takenAt: asset.localDateTime ?? asset.fileCreatedAt,
        contentHash: hashOf([caption, place, ...people]),
      },
      identities: [],
    };
  }

  private async listAssets(
    page: number,
    captionedBefore: string[],
  ): Promise<ImmichTaskResult> {
    const response = await this.post<SearchPage>('/search/metadata', {
      page,
      size: PAGE_SIZE,
      withExif: true,
      withPeople: true,
      order: 'asc',
    });
    const captioned = response.assets.items.filter((asset) => {
      return !asset.isTrashed && asset.exifInfo?.description?.trim();
    });

    const savedStates = await this.getContentState(
      captioned.map(({ id }) => {
        return externalId(id);
      }),
    );
    const output = captioned
      .map((asset) => {
        return { asset, content: this.toContent(asset) };
      })
      .filter(({ asset, content }) => {
        const saved = savedStates.get(externalId(asset.id));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).contentHash !==
            content.metadata.contentHash
        );
      })
      .map(({ asset, content }) => {
        return new BaseTaskOutput({
          code: 200,
          id: externalId(asset.id),
          timestamp: new Date(asset.fileCreatedAt),
          content,
          searchableText: this.toSearchableText(content),
        });
      });

    const allCaptioned = [
      ...captionedBefore,
      ...captioned.map(({ id }) => {
        return id;
      }),
    ];
    if (response.assets.nextPage) {
      return new ImmichTaskResult({
        output,
        tasks: [
          new ImmichTask('listAssets', {
            page: Number(response.assets.nextPage),
            captioned: allCaptioned,
          }),
        ],
      });
    }

    // Deleted, trashed, or no longer captioned
    const goneIds = await this.getKnownExternalIds(ID_PREFIX);
    allCaptioned.forEach((id) => {
      goneIds.delete(externalId(id));
    });
    this.logger?.logWithContext(
      immichLogs.libraryListed.replace({
        captionedCount: allCaptioned.length,
        deletedCount: goneIds.size,
      }),
      this.logContext('listAssets'),
    );
    return new ImmichTaskResult({
      output: [
        ...output,
        ...[...goneIds].map((id) => {
          return new BaseTaskOutput({ code: 200, id, deleted: true });
        }),
      ],
    });
  }

  private async post<T>(path: string, body: object): Promise<T> {
    const response = await this.client.request(path, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return (await response.json()) as T;
  }

  private logContext(method: string) {
    return {
      module: ImmichIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function externalId(assetId: string): string {
  return `${ID_PREFIX}${assetId}`;
}

function hashOf(parts: string[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: ImmichIntegration,
  };
};
