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
import { ApiClient } from '../../_base/http';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import {
  listVersions,
  PaperlessDocument,
  readDocuments,
  readNames,
} from './paperless-api';
import { paperlessLogs } from './paperless-ngx.log';

const ID_PREFIX = 'paperless-ngx:';
// A document can hold hundreds of pages of text, so not too many at once
const DOCUMENTS_PER_TASK = 20;

export type PaperlessTaskType = 'start' | 'readDocuments';

export class PaperlessTask extends BaseTask<{ ids?: number[] }> {
  type: PaperlessTaskType;

  constructor(type: PaperlessTaskType, payload: { ids?: number[] } = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class PaperlessTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: PaperlessTask[];

  constructor(config: Partial<PaperlessTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
  }
}

/** A document with the names of what it's filed under, instead of ids. */
export interface PaperlessRawDocument {
  document: PaperlessDocument;
  correspondent: string | null;
  documentType: string | null;
  tags: string[];
}

export class PaperlessIntegration extends BaseIntegration {
  private client: ApiClient;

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
    const token = (stringValue(credentials.apiToken) ?? '').trim();
    this.client = new ApiClient(
      'Paperless-ngx',
      stringValue(credentials.serverUrl) ?? '',
      { Authorization: `Token ${token}`, Accept: 'application/json' },
    );
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.client.getJson('/api/documents/', { page_size: 1 });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        paperlessLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: PaperlessTask): Promise<PaperlessTaskResult> {
    this.logger?.logWithContext(
      paperlessLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.compareDocuments();
    }
    if (task.type === 'readDocuments') {
      return this.readDocuments(task.payload.ids ?? []);
    }
    this.logger?.warnWithContext(
      paperlessLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new PaperlessTaskResult();
  }

  public toContent(raw: PaperlessRawDocument): BaseContent {
    const { document, correspondent, documentType, tags } = raw;
    const notes = (document.notes ?? []).map((note) => {
      return note.note;
    });
    const text = [document.content, ...notes].filter(Boolean).join('\n\n');

    return {
      title: document.title,
      body: text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: `${this.client.baseUrl}/documents/${document.id}/details`,
      metadata: {
        documentId: document.id,
        modifiedDate: document.modified,
        originalFileName: document.original_file_name,
        mimeType: document.mime_type ?? null,
        pageCount: document.page_count ?? null,
        correspondent,
        documentType,
        tags,
        textTruncated: text.length > MAX_FILE_TEXT_LENGTH,
      },
      identities: correspondent
        ? [{ value: correspondent.toLowerCase(), role: 'participant' }]
        : [],
    };
  }

  /** Lists every document and works out which are new, changed or gone. */
  private async compareDocuments(): Promise<PaperlessTaskResult> {
    const versions = await listVersions(this.client);
    const savedStates = await this.getContentState(
      versions.map((version) => {
        return externalId(version.id);
      }),
    );
    const changedIds = versions
      .filter((version) => {
        const saved = savedStates.get(externalId(version.id));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).modifiedDate !== version.modified
        );
      })
      .map((version) => {
        return version.id;
      });
    const goneIds = await this.findGoneIds(versions);
    this.logger?.logWithContext(
      paperlessLogs.documentsCompared.replace({
        documentCount: versions.length,
        changedCount: changedIds.length,
        deletedCount: goneIds.length,
      }),
      this.logContext('compareDocuments'),
    );

    return new PaperlessTaskResult({
      output: goneIds.map(deletion),
      tasks: chunk(changedIds, DOCUMENTS_PER_TASK).map((ids) => {
        return new PaperlessTask('readDocuments', { ids });
      }),
    });
  }

  private async findGoneIds(versions: { id: number }[]): Promise<number[]> {
    const knownIds = await this.getKnownExternalIds(ID_PREFIX);
    versions.forEach((version) => {
      knownIds.delete(externalId(version.id));
    });
    const missingIds = [...knownIds].map((id) => {
      return Number(id.slice(ID_PREFIX.length));
    });

    // Deleting a document while the pages are read shifts the rest, which can
    // hide one that still exists. So each missing one is asked for by id.
    const goneIds = new Set(missingIds);
    for (const ids of chunk(missingIds, 100)) {
      for (const document of await readDocuments(this.client, ids)) {
        goneIds.delete(document.id);
      }
    }
    return [...goneIds];
  }

  private async readDocuments(ids: number[]): Promise<PaperlessTaskResult> {
    const documents = await readDocuments(this.client, ids);
    // Only the names these documents use
    const [correspondents, documentTypes, tags] = await Promise.all([
      readNames(
        this.client,
        'correspondents',
        documents.map(({ correspondent }) => correspondent).filter(isId),
      ),
      readNames(
        this.client,
        'document_types',
        documents.map(({ document_type }) => document_type).filter(isId),
      ),
      readNames(
        this.client,
        'tags',
        documents.flatMap(({ tags }) => tags),
      ),
    ]);

    return new PaperlessTaskResult({
      output: documents.map((document) => {
        const content = this.toContent({
          document,
          correspondent: correspondents.get(document.correspondent) ?? null,
          documentType: documentTypes.get(document.document_type) ?? null,
          tags: document.tags
            .map((id) => {
              return tags.get(id);
            })
            .filter(Boolean),
        });
        return new BaseTaskOutput({
          code: 200,
          id: externalId(document.id),
          timestamp: new Date(document.created),
          content,
          searchableText: this.toSearchableText(content),
        });
      }),
    });
  }

  /** Adds what the document is filed under, which its text may not mention. */
  public toSearchableText(content: BaseContent): string {
    const { correspondent, documentType, tags, originalFileName } =
      content.metadata;
    return [
      super.toSearchableText(content),
      correspondent,
      documentType,
      ...(tags as string[]),
      originalFileName,
    ]
      .filter(Boolean)
      .join(' ');
  }

  private logContext(method: string) {
    return {
      module: PaperlessIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function externalId(documentId: number): string {
  return `${ID_PREFIX}${documentId}`;
}

function deletion(documentId: number): BaseTaskOutput {
  return new BaseTaskOutput({
    code: 200,
    id: externalId(documentId),
    deleted: true,
  });
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: PaperlessIntegration,
  };
};

function isId(id: number | null): id is number {
  return id !== null && id !== undefined;
}
