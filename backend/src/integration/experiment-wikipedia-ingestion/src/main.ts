import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
} from '../../_base/main';
import { experimentWikipediaIngestionLogs } from './experiment-wikipedia-ingestion.log';

interface WikipediaArticleListEntry {
  title: string;
  category: string;
}

export type ExperimentWikipediaIngestionTaskType = 'start' | 'fetchArticle';

export class ExperimentWikipediaIngestionTaskPayload {
  title?: string;
  category?: string;

  constructor(config?: ExperimentWikipediaIngestionTaskPayload) {
    this.title = config?.title;
    this.category = config?.category;
  }
}

export class ExperimentWikipediaIngestionTask extends BaseTask {
  type: ExperimentWikipediaIngestionTaskType;
  payload: ExperimentWikipediaIngestionTaskPayload;

  constructor(
    type: ExperimentWikipediaIngestionTaskType,
    payload: ExperimentWikipediaIngestionTaskPayload,
  ) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

// Raw fields fetched from the MediaWiki API for a single article, before
// mapping into the consistent BaseContent shape via toContent().
export interface WikipediaRawArticle {
  title: string;
  category: string;
  pageId: number;
  extract: string;
  fullUrl: string;
}

export class ExperimentWikipediaIngestionTaskOutput extends BaseTaskOutput {
  id: string;
  content: BaseContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    content: BaseContent;
    timestamp: Date | null;
    searchableText: string;
  }) {
    super(config);
    this.id = config.id;
    this.content = config.content;
    this.timestamp = config.timestamp;
    this.searchableText = config.searchableText;
  }
}

export class ExperimentWikipediaIngestionTaskResult extends BaseTaskResult {
  output: ExperimentWikipediaIngestionTaskOutput[];
  tasks?: ExperimentWikipediaIngestionTask[];

  constructor(config?: ExperimentWikipediaIngestionTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

// No real credentials needed - the article set is a fixed, committed list
// (articles.json), not user-supplied config. The manifest's single "note"
// field exists only so the *stored* credentials object on the
// user_integration row is non-empty - PollingScheduler.checkForDuePolls()
// (see backend/src/integration/_polling/polling.scheduler.ts) skips any
// integration whose credentials are empty, as a guard against broken
// OAuth reconnects, and can't tell that apart from an integration that
// legitimately needs none. Confirmed live: creating this integration
// with credentials: {} silently stalled it forever (never past
// "pending"/lastSyncAt: null) until patched with a placeholder value.
export class ExperimentWikipediaIngestionAuthCredentials extends BaseAuthCredentials {
  constructor() {
    super();
  }
}

const MEDIAWIKI_API = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT =
  'YewSearchExperiment/1.0 (lab/alan/search-tuning; experiment-wikipedia-ingestion integration)';
// Matches the crawler integration's body cap (see crawler/src/main.ts) so
// content shape/size is comparable between the two datasets in the eval.
const BODY_CHAR_CAP = 10000;
const MAX_FETCH_RETRIES = 5;

export class ExperimentWikipediaIngestionIntegration extends BaseIntegration {
  constructor(
    credentials: ExperimentWikipediaIngestionAuthCredentials,
    contentExists?: any,
    credentialService?: any,
    userIntegrationId?: string,
    logger?: any,
    contentStateReader?: any,
    manifest?: any,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      manifest,
    );

    if (this.logger) {
      this.logger.logWithContext(
        experimentWikipediaIngestionLogs.constructorCalled,
        {
          module: 'ExperimentWikipediaIngestionIntegration',
          method: 'constructor',
          userIntegrationId,
        },
      );
    }
  }

  // No real auth to validate - always succeeds. See
  // ExperimentWikipediaIngestionAuthCredentials.
  public async validateAuthentication(): Promise<boolean> {
    if (this.logger) {
      this.logger.logWithContext(
        experimentWikipediaIngestionLogs.validateAuthenticationCalled,
        {
          module: 'ExperimentWikipediaIngestionIntegration',
          method: 'validateAuthentication',
          userIntegrationId: this.userIntegrationId,
        },
      );
    }
    return true;
  }

  public async runTask(
    task: ExperimentWikipediaIngestionTask,
  ): Promise<ExperimentWikipediaIngestionTaskResult> {
    if (this.logger) {
      this.logger.logWithContext(
        experimentWikipediaIngestionLogs.runTaskReceived.replace({
          taskType: task.type,
        }),
        {
          module: 'ExperimentWikipediaIngestionIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    if (task.type === 'start') {
      if (this.logger) {
        this.logger.logWithContext(
          experimentWikipediaIngestionLogs.runTaskRoutedStart,
          {
            module: 'ExperimentWikipediaIngestionIntegration',
            method: 'runTask',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }

      // One task per article (not batched into one giant task) - mirrors
      // the crawler integration's per-page task model, so individual
      // article failures don't lose the rest of the run, and the
      // task-runner's existing concurrency (see polling.processor.ts)
      // naturally parallelizes fetches instead of this integration
      // reimplementing its own throttling.
      //
      const tasks = this.loadArticleList().map(
        (article) =>
          new ExperimentWikipediaIngestionTask(
            'fetchArticle',
            new ExperimentWikipediaIngestionTaskPayload({
              title: article.title,
              category: article.category,
            }),
          ),
      );

      if (this.logger) {
        this.logger.logWithContext(
          experimentWikipediaIngestionLogs.startFanOutCreated.replace({
            taskCount: tasks.length,
          }),
          {
            module: 'ExperimentWikipediaIngestionIntegration',
            method: 'runTask',
            userIntegrationId: this.userIntegrationId,
            taskCount: tasks.length,
          },
        );
      }

      return new ExperimentWikipediaIngestionTaskResult({ output: [], tasks });
    }

    if (task.type === 'fetchArticle') {
      if (this.logger) {
        this.logger.logWithContext(
          experimentWikipediaIngestionLogs.runTaskRoutedFetchArticle,
          {
            module: 'ExperimentWikipediaIngestionIntegration',
            method: 'runTask',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return this.handleFetchArticle(task);
    }

    if (this.logger) {
      this.logger.warnWithContext(
        experimentWikipediaIngestionLogs.runTaskUnknownType.replace({
          taskType: task.type,
        }),
        {
          module: 'ExperimentWikipediaIngestionIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    return new ExperimentWikipediaIngestionTaskResult({
      output: [],
      tasks: [],
    });
  }

  private async handleFetchArticle(
    task: ExperimentWikipediaIngestionTask,
  ): Promise<ExperimentWikipediaIngestionTaskResult> {
    const { title, category } = task.payload;

    if (!title) {
      return new ExperimentWikipediaIngestionTaskResult({
        output: [],
        tasks: [],
      });
    }

    // externalId = title (stable within our fixed, committed list) -
    // dedupes against re-fetching on subsequent polls, same shouldFetch
    // pattern the crawler integration uses (default refreshMode is
    // effectively "new_only": once ingested, never refetched).
    const existing = await this.getContentState([title]);
    if (existing.has(title)) {
      if (this.logger) {
        this.logger.logWithContext(
          experimentWikipediaIngestionLogs.fetchArticleSkippedAlreadyFetched.replace(
            { title },
          ),
          {
            module: 'ExperimentWikipediaIngestionIntegration',
            method: 'handleFetchArticle',
            userIntegrationId: this.userIntegrationId,
            title,
          },
        );
      }
      return new ExperimentWikipediaIngestionTaskResult({
        output: [],
        tasks: [],
      });
    }

    if (this.logger) {
      this.logger.logWithContext(
        experimentWikipediaIngestionLogs.fetchArticleStarted.replace({
          title,
          category: category || '',
        }),
        {
          module: 'ExperimentWikipediaIngestionIntegration',
          method: 'handleFetchArticle',
          userIntegrationId: this.userIntegrationId,
          title,
          category,
        },
      );
    }

    let raw: WikipediaRawArticle | null;
    try {
      raw = await this.fetchArticle(title, category || '');
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          experimentWikipediaIngestionLogs.fetchArticleFailed.replace({
            title,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'ExperimentWikipediaIngestionIntegration',
            method: 'handleFetchArticle',
            userIntegrationId: this.userIntegrationId,
            title,
          },
        );
      }
      throw error;
    }

    if (!raw) {
      if (this.logger) {
        this.logger.warnWithContext(
          experimentWikipediaIngestionLogs.fetchArticleMissing.replace({
            title,
          }),
          {
            module: 'ExperimentWikipediaIngestionIntegration',
            method: 'handleFetchArticle',
            userIntegrationId: this.userIntegrationId,
            title,
          },
        );
      }
      return new ExperimentWikipediaIngestionTaskResult({
        output: [],
        tasks: [],
      });
    }

    const content = this.toContent(raw);
    const output = new ExperimentWikipediaIngestionTaskOutput({
      code: 200,
      id: title,
      content,
      timestamp: new Date(),
      searchableText: this.toSearchableText(content),
    });

    if (this.logger) {
      this.logger.logWithContext(
        experimentWikipediaIngestionLogs.fetchArticleComplete.replace({
          title,
          extractLength: raw.extract.length,
        }),
        {
          module: 'ExperimentWikipediaIngestionIntegration',
          method: 'handleFetchArticle',
          userIntegrationId: this.userIntegrationId,
          title,
          extractLength: raw.extract.length,
        },
      );
    }

    return new ExperimentWikipediaIngestionTaskResult({
      output: [output],
      tasks: [],
    });
  }

  // require(), not an ES import, matching how manifest.json is loaded in
  // `export const integration` below - confirmed working in production
  // already for the crawler integration's manifest.json, which ships via
  // nest-cli.json's "integration/**/*.json" asset-copy rule (see
  // backend/nest-cli.json). Returned directly (not assigned to a
  // variable first) to satisfy @typescript-eslint/no-var-requires, same
  // as the crawler's inline `manifest: require(...)` pattern.
  private loadArticleList(): WikipediaArticleListEntry[] {
    return require('../articles.json');
  }

  private async fetchArticle(
    title: string,
    category: string,
  ): Promise<WikipediaRawArticle | null> {
    const params = new URLSearchParams({
      action: 'query',
      prop: 'extracts|info',
      explaintext: '1',
      inprop: 'url',
      redirects: '1',
      titles: title,
      format: 'json',
    });
    const url = `${MEDIAWIKI_API}?${params.toString()}`;

    for (let attempt = 1; attempt <= MAX_FETCH_RETRIES; attempt++) {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
      });

      if (response.status === 429) {
        const delayMs = 2000 * attempt;
        if (this.logger) {
          this.logger.logWithContext(
            experimentWikipediaIngestionLogs.fetchArticleRetrying.replace({
              title,
              delayMs,
              attempt,
            }),
            {
              module: 'ExperimentWikipediaIngestionIntegration',
              method: 'fetchArticle',
              userIntegrationId: this.userIntegrationId,
              title,
              attempt,
            },
          );
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      if (!response.ok) {
        throw new Error(
          `MediaWiki API request failed for "${title}": ${response.status}`,
        );
      }

      const data = await response.json();
      const pages = data?.query?.pages || {};
      const page: any = Object.values(pages)[0];

      // A negative/missing pageid means the title doesn't resolve to a
      // real article (e.g. renamed/removed since articles.json was
      // committed) - skip it rather than failing the whole run.
      if (!page || page.missing !== undefined || !page.pageid) {
        return null;
      }

      return {
        title: page.title || title,
        category,
        pageId: page.pageid,
        extract: String(page.extract || ''),
        fullUrl:
          page.fullurl ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      };
    }

    throw new Error(
      `MediaWiki API rate-limited "${title}" past ${MAX_FETCH_RETRIES} retries`,
    );
  }

  /**
   * Map a raw fetched article into the consistent BaseContent shape.
   * `body` is the plain-text extract (already plaintext via
   * explaintext=1, no HTML stripping needed unlike the crawler
   * integration), truncated to the same cap the crawler uses for parity
   * between the two datasets.
   */
  public toContent(raw: WikipediaRawArticle): BaseContent {
    const body = raw.extract.slice(0, BODY_CHAR_CAP);

    return {
      title: raw.title,
      summary: body.slice(0, 200),
      body,
      source: raw.fullUrl,
      metadata: {
        category: raw.category,
        pageId: raw.pageId,
        fullUrl: raw.fullUrl,
      },
    };
  }
}

export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: ExperimentWikipediaIngestionIntegration,
  };
};
