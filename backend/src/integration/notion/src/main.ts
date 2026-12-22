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
  reservedCredential,
  stringValue,
} from '../../_base/main';
import { ApiClient, ApiError } from '../../_base/http';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import {
  blockText,
  NotionBlock,
  NotionProperty,
  pageTitle,
  propertyLines,
} from './notion-text';
import { notionLogs } from './notion.log';

const ID_PREFIX = 'notion:';
const PAGE_SIZE = 100;
// Each page takes a request per block with children, and Notion allows about
// three requests a second
const PAGES_PER_TASK = 10;
// Deeper blocks are rare, and each level is another request
const MAX_BLOCK_DEPTH = 5;

export type NotionTaskType = 'start' | 'readPages';

export class NotionTask extends BaseTask<{ ids?: string[] }> {
  type: NotionTaskType;

  constructor(type: NotionTaskType, payload: { ids?: string[] } = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class NotionTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: NotionTask[];

  constructor(config: Partial<NotionTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

interface NotionPage {
  id: string;
  object: 'page' | 'database';
  url: string;
  created_time: string;
  last_edited_time: string;
  in_trash?: boolean;
  archived?: boolean;
  parent: { type: string };
  properties: Record<string, NotionProperty>;
  created_by?: { id: string };
}

export interface NotionRawPage {
  page: NotionPage;
  text: string;
}

interface NotionSyncState {
  searchedAt?: string; // When the last sync listed the pages
}

export class NotionIntegration extends BaseIntegration {
  private client: ApiClient;
  private syncState: NotionSyncState;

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
    this.syncState = reservedCredential(credentials, '__syncState');
    const token = (stringValue(credentials.apiToken) ?? '').trim();
    this.client = new ApiClient('Notion', 'https://api.notion.com/v1', {
      Authorization: `Bearer ${token}`,
      'Notion-Version': '2022-06-28',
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
        notionLogs.authenticationValidationFailed.replace({ error: message }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: NotionTask): Promise<NotionTaskResult> {
    this.logger?.logWithContext(
      notionLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.comparePages();
    }
    if (task.type === 'readPages') {
      return this.readPages(task.payload.ids ?? []);
    }
    this.logger?.warnWithContext(
      notionLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new NotionTaskResult();
  }

  public toContent(raw: NotionRawPage): BaseContent {
    const { page, text } = raw;
    return {
      title: pageTitle(page.properties) || 'Untitled',
      body: text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: page.url,
      metadata: {
        pageId: page.id,
        isDatabaseEntry: page.parent.type === 'database_id',
        createdDate: page.created_time,
        modifiedDate: page.last_edited_time,
        textTruncated: text.length > MAX_FILE_TEXT_LENGTH,
      },
      // Notion only gives people's ids to an integration without the
      // "read user information" capability
      identities: [],
    };
  }

  /** Lists every page shared with the integration, without its content. */
  private async comparePages(): Promise<NotionTaskResult> {
    const searchedAt = new Date().toISOString();
    // Notion rounds edit times down to the minute, so an edit made later in
    // the minute the last sync ran has the same time as what that sync saved
    const lastSearchedAt = new Date(this.syncState.searchedAt ?? 0);
    const lastSearchMinute = lastSearchedAt.setUTCSeconds(0, 0);
    const pages = await this.searchPages();
    const savedStates = await this.getContentState(
      pages.map(({ id }) => {
        return externalId(id);
      }),
    );
    const changedIds = pages
      .filter((page) => {
        const saved = savedStates.get(externalId(page.id));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).modifiedDate !== page.last_edited_time ||
          new Date(page.last_edited_time).getTime() >= lastSearchMinute
        );
      })
      .map(({ id }) => {
        return id;
      });

    // Saved pages search didn't return: deleted, in the trash, no longer
    // shared, or just missing from search, which isn't always complete or
    // current. Reading each one tells which, and removes only the gone ones.
    const missingIds = await this.getKnownExternalIds(ID_PREFIX);
    pages.forEach(({ id }) => {
      missingIds.delete(externalId(id));
    });

    this.logger?.logWithContext(
      notionLogs.pagesCompared.replace({
        pageCount: pages.length,
        changedCount: changedIds.length,
        missingCount: missingIds.size,
      }),
      this.logContext('comparePages'),
    );
    const toRead = [
      ...changedIds,
      ...[...missingIds].map((id) => {
        return id.slice(ID_PREFIX.length);
      }),
    ];
    const tasks: NotionTask[] = [];
    for (let start = 0; start < toRead.length; start += PAGES_PER_TASK) {
      tasks.push(
        new NotionTask('readPages', {
          ids: toRead.slice(start, start + PAGES_PER_TASK),
        }),
      );
    }
    return new NotionTaskResult({ tasks, syncState: { searchedAt } });
  }

  private async searchPages(): Promise<NotionPage[]> {
    const pages: NotionPage[] = [];
    let cursor: string | undefined;
    do {
      const result = await this.post<{
        results: NotionPage[];
        has_more: boolean;
        next_cursor: string | null;
      }>('/search', {
        filter: { property: 'object', value: 'page' },
        page_size: PAGE_SIZE,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      pages.push(
        ...result.results.filter((page) => {
          return !page.in_trash && !page.archived;
        }),
      );
      cursor = result.has_more ? (result.next_cursor ?? undefined) : undefined;
    } while (cursor);
    return pages;
  }

  private async readPages(ids: string[]): Promise<NotionTaskResult> {
    const output: BaseTaskOutput[] = [];
    for (const id of ids) {
      const page = await this.readPage(id);
      if (!page || page.in_trash || page.archived) {
        output.push(
          new BaseTaskOutput({ code: 200, id: externalId(id), deleted: true }),
        );
        continue;
      }
      const lines = [
        ...propertyLines(page.properties),
        ...(await this.readBlocks(id, 0)),
      ];
      const content = this.toContent({ page, text: lines.join('\n') });
      output.push(
        new BaseTaskOutput({
          code: 200,
          id: externalId(id),
          timestamp: new Date(page.last_edited_time),
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    }
    return new NotionTaskResult({ output });
  }

  /** Null when it was deleted, or is no longer shared, since it was listed. */
  private async readPage(id: string): Promise<NotionPage | null> {
    try {
      return await this.client.getJson<NotionPage>(`/pages/${id}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /** A block's children as lines of text, nested ones indented. */
  private async readBlocks(blockId: string, depth: number): Promise<string[]> {
    const lines: string[] = [];
    let cursor: string | undefined;
    do {
      const result = await this.client.getJson<{
        results: NotionBlock[];
        has_more: boolean;
        next_cursor: string | null;
      }>(`/blocks/${blockId}/children`, {
        page_size: PAGE_SIZE,
        start_cursor: cursor,
      });
      for (const block of result.results) {
        const text = blockText(block);
        if (text) {
          lines.push(`${'  '.repeat(depth)}${text}`);
        }
        // A child page is a result of its own
        const isPage = ['child_page', 'child_database'].includes(block.type);
        if (block.has_children && !isPage && depth < MAX_BLOCK_DEPTH) {
          lines.push(...(await this.readBlocks(block.id, depth + 1)));
        }
      }
      cursor = result.has_more ? (result.next_cursor ?? undefined) : undefined;
    } while (cursor);
    return lines;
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
      module: NotionIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function externalId(pageId: string): string {
  return `${ID_PREFIX}${pageId}`;
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: NotionIntegration,
  };
};
