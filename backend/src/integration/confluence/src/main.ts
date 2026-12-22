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
} from '../../_base/main';
import { ApiClient } from '../../_base/http';
import { atlassianClient } from '../../_base/atlassian';
import { confluenceToText } from '../../../common/html-text/html-to-text';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { confluenceLogs } from './confluence.log';

const PAGE_SIZE = 250;
// Pages can be long, so not too many in one task's results
const PAGES_PER_TASK = 25;

type Kind = 'pages' | 'blogposts';
const KINDS: Kind[] = ['pages', 'blogposts'];

interface Space {
  id: string;
  key: string;
  name: string;
}

interface ConfluencePage {
  id: string;
  title: string;
  spaceId: string;
  authorId?: string;
  createdAt: string;
  version: { number: number; createdAt: string; authorId?: string };
  body?: { storage?: { value: string } };
  _links?: { webui?: string };
}

interface Results<T> {
  results: T[];
  _links?: { next?: string };
}

export type ConfluenceTaskType =
  'start' | 'listPages' | 'readPages' | 'removeMissingPages';

export interface ConfluenceTaskPayload {
  space?: Space;
  kind?: Kind;
  cursor?: string;
  ids?: string[];
  // listPages: the saved pages not listed yet. Those left after the last
  // page are removed.
  unseen?: string[];
}

export class ConfluenceTask extends BaseTask<ConfluenceTaskPayload> {
  type: ConfluenceTaskType;

  constructor(type: ConfluenceTaskType, payload: ConfluenceTaskPayload = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class ConfluenceTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: ConfluenceTask[];
  syncState?: Record<string, unknown>;

  constructor(config: Partial<ConfluenceTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export interface ConfluenceRawPage {
  page: ConfluencePage;
  space: Space;
  kind: Kind;
  authors: Map<string, { name: string; email?: string }>;
}

export class ConfluenceIntegration extends BaseIntegration {
  private client: ApiClient;
  private siteUrl: string;
  private chosenSpaces: string[];
  private syncState: Record<string, unknown>;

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
    ({ client: this.client, siteUrl: this.siteUrl } = atlassianClient(
      'Confluence',
      credentials,
      '/wiki/api/v2',
    ));
    this.chosenSpaces = String(credentials.spaces ?? '')
      .split(',')
      .map((key) => {
        return key.trim().toUpperCase();
      })
      .filter(Boolean);
    this.syncState = reservedCredential(credentials, '__syncState');
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.listSpaces();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        confluenceLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: ConfluenceTask): Promise<ConfluenceTaskResult> {
    this.logger?.logWithContext(
      confluenceLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    const { space, kind, cursor, ids, unseen } = task.payload;
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'listPages') {
      return this.listPages(space, kind, cursor, unseen);
    }
    if (task.type === 'readPages') {
      return this.readPages(space, kind, ids);
    }
    // Queued by an earlier version, which listed everything a second time
    if (task.type === 'removeMissingPages') {
      return this.removeMissingPages(space, kind);
    }
    this.logger?.warnWithContext(
      confluenceLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new ConfluenceTaskResult();
  }

  public toContent(raw: ConfluenceRawPage): BaseContent {
    const { page, space, kind, authors } = raw;
    const text = confluenceToText(page.body?.storage?.value ?? '');
    const author = authors.get(page.authorId);
    const editor = authors.get(page.version.authorId);
    return {
      title: page.title,
      body: text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: page._links?.webui
        ? `${this.siteUrl}/wiki${page._links.webui}`
        : `${this.siteUrl}/wiki/spaces/${space.key}/pages/${page.id}`,
      metadata: {
        spaceKey: space.key,
        spaceName: space.name,
        kind: kind === 'pages' ? 'page' : 'blog post',
        version: page.version.number,
        createdDate: page.createdAt,
        modifiedDate: page.version.createdAt,
        textTruncated: text.length > MAX_FILE_TEXT_LENGTH,
      },
      identities: [
        ...personIdentities(author, 'sender'),
        ...(editor && editor !== author
          ? personIdentities(editor, 'participant')
          : []),
      ],
    };
  }

  /** Adds the space's name. */
  public toSearchableText(content: BaseContent): string {
    return `${super.toSearchableText(content)} ${String(content.metadata.spaceName)}`;
  }

  private async start(): Promise<ConfluenceTaskResult> {
    const spaces = await this.listSpaces();

    // Spaces that were deleted, or are no longer chosen
    const spaceIds = new Set(
      spaces.map((space) => {
        return space.id;
      }),
    );
    const output: BaseTaskOutput[] = [];
    const syncState: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(this.syncState)) {
      const spaceId = key.replace(/^space:/, '');
      if (value && spaceId !== key && !spaceIds.has(spaceId)) {
        const ids = await this.getKnownExternalIds(`confluence:${spaceId}:`);
        output.push(...deletions(ids));
        syncState[key] = null;
      }
    }
    spaces.forEach((space) => {
      syncState[`space:${space.id}`] = { key: space.key };
    });

    return new ConfluenceTaskResult({
      output,
      syncState,
      tasks: spaces.flatMap((space) => {
        return KINDS.map((kind) => {
          return new ConfluenceTask('listPages', { space, kind });
        });
      }),
    });
  }

  private async listSpaces(): Promise<Space[]> {
    const spaces = await this.listAll<Space>('/spaces', {
      status: 'current',
      // Personal spaces only when asked for by key
      type: this.chosenSpaces.length > 0 ? undefined : 'global',
      keys:
        this.chosenSpaces.length > 0 ? this.chosenSpaces.join(',') : undefined,
    });
    const missing = this.chosenSpaces.filter((key) => {
      return !spaces.some((space) => {
        return space.key.toUpperCase() === key;
      });
    });
    if (missing.length > 0) {
      throw new Error(
        `Confluence has no space ${missing.join(', ')}, or you can't see it`,
      );
    }
    return spaces.map(({ id, key, name }) => {
      return { id, key, name };
    });
  }

  /** One page of a space's pages or blog posts, without their text. */
  private async listPages(
    space: Space,
    kind: Kind,
    cursor: string | undefined,
    unseenIds: string[] | undefined,
  ): Promise<ConfluenceTaskResult> {
    const prefix = externalId(space.id, kind, '');
    // Read on the first page, so a page created during the listing can't be
    // taken for a removed one. A listing that began before this was tracked
    // removes nothing.
    const tracksRemovals = unseenIds !== undefined || !cursor;
    const unseen = new Set(
      !tracksRemovals
        ? []
        : (unseenIds ??
            [...(await this.getKnownExternalIds(prefix))].map((id) => {
              return id.slice(prefix.length);
            })),
    );
    const result = await this.client.getJson<Results<ConfluencePage>>(
      `/spaces/${space.id}/${kind}`,
      { status: 'current', limit: PAGE_SIZE, cursor },
    );
    result.results.forEach((page) => {
      unseen.delete(page.id);
    });
    const savedStates = await this.getContentState(
      result.results.map((page) => {
        return externalId(space.id, kind, page.id);
      }),
    );
    const changedIds = result.results
      .filter((page) => {
        const saved = savedStates.get(externalId(space.id, kind, page.id));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).version !== page.version.number
        );
      })
      .map((page) => {
        return page.id;
      });
    this.logger?.logWithContext(
      confluenceLogs.pagesListed.replace({
        count: result.results.length,
        kind,
        spaceId: space.id,
        changedCount: changedIds.length,
      }),
      this.logContext('listPages'),
    );

    const tasks: ConfluenceTask[] = [];
    for (let start = 0; start < changedIds.length; start += PAGES_PER_TASK) {
      const ids = changedIds.slice(start, start + PAGES_PER_TASK);
      tasks.push(new ConfluenceTask('readPages', { space, kind, ids }));
    }
    const next = nextCursor(result);
    if (next) {
      tasks.push(
        new ConfluenceTask('listPages', {
          space,
          kind,
          cursor: next,
          ...(tracksRemovals ? { unseen: [...unseen] } : {}),
        }),
      );
      return new ConfluenceTaskResult({ tasks });
    }
    if (tracksRemovals) {
      this.logger?.logWithContext(
        confluenceLogs.missingRemoved.replace({
          count: unseen.size,
          kind,
          spaceId: space.id,
        }),
        this.logContext('listPages'),
      );
    }
    return new ConfluenceTaskResult({
      tasks,
      output: deletions(
        [...unseen].map((id) => {
          return prefix + id;
        }),
      ),
    });
  }

  private async readPages(
    space: Space,
    kind: Kind,
    ids: string[],
  ): Promise<ConfluenceTaskResult> {
    const { results } = await this.client.getJson<Results<ConfluencePage>>(
      `/${kind}`,
      { id: ids.join(','), 'body-format': 'storage', limit: PAGE_SIZE },
    );
    const authors = await this.readPeople(
      results.flatMap((page) => {
        return [page.authorId, page.version.authorId];
      }),
    );
    return new ConfluenceTaskResult({
      output: results.map((page) => {
        const content = this.toContent({ page, space, kind, authors });
        return new BaseTaskOutput({
          code: 200,
          id: externalId(space.id, kind, page.id),
          timestamp: new Date(page.version.createdAt),
          content,
          searchableText: this.toSearchableText(content),
        });
      }),
    });
  }

  /** Lists every id again, and removes saved pages that aren't there. */
  private async removeMissingPages(
    space: Space,
    kind: Kind,
  ): Promise<ConfluenceTaskResult> {
    const prefix = externalId(space.id, kind, '');
    const missingIds = await this.getKnownExternalIds(prefix);
    if (missingIds.size > 0) {
      const pages = await this.listAll<{ id: string }>(
        `/spaces/${space.id}/${kind}`,
        { status: 'current' },
      );
      pages.forEach((page) => {
        missingIds.delete(`${prefix}${page.id}`);
      });
    }
    this.logger?.logWithContext(
      confluenceLogs.missingRemoved.replace({
        count: missingIds.size,
        kind,
        spaceId: space.id,
      }),
      this.logContext('removeMissingPages'),
    );
    return new ConfluenceTaskResult({ output: deletions(missingIds) });
  }

  private async readPeople(
    accountIds: string[],
  ): Promise<Map<string, { name: string; email?: string }>> {
    const ids = [...new Set(accountIds.filter(Boolean))];
    const people = new Map<string, { name: string; email?: string }>();
    if (ids.length === 0) {
      return people;
    }
    const response = await this.client.request('/users-bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountIds: ids }),
    });
    const { results } = (await response.json()) as Results<{
      accountId: string;
      displayName?: string;
      email?: string;
    }>;
    results.forEach((user) => {
      if (user.displayName) {
        people.set(user.accountId, {
          name: user.displayName,
          email: user.email || undefined,
        });
      }
    });
    return people;
  }

  private async listAll<T>(
    path: string,
    query: Record<string, string | undefined>,
  ): Promise<T[]> {
    const items: T[] = [];
    let cursor: string | undefined;
    do {
      const result = await this.client.getJson<Results<T>>(path, {
        ...query,
        limit: PAGE_SIZE,
        cursor,
      });
      items.push(...result.results);
      cursor = nextCursor(result);
    } while (cursor);
    return items;
  }

  private logContext(method: string) {
    return {
      module: ConfluenceIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function externalId(spaceId: string, kind: Kind, pageId: string): string {
  return `confluence:${spaceId}:${kind}:${pageId}`;
}

/** The cursor in `_links.next`, a relative URL. */
function nextCursor(result: Results<unknown>): string | undefined {
  const next = result._links?.next;
  return next
    ? (new URL(next, 'https://x.invalid').searchParams.get('cursor') ??
        undefined)
    : undefined;
}

function deletions(ids: Iterable<string>): BaseTaskOutput[] {
  return [...ids].map((id) => {
    return new BaseTaskOutput({ code: 200, id, deleted: true });
  });
}

function personIdentities(
  person: { name: string; email?: string } | undefined,
  role: 'sender' | 'participant',
) {
  return [person?.email, person?.name].filter(Boolean).map((value) => {
    return { value: value.toLowerCase(), role };
  });
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: ConfluenceIntegration,
  };
};
