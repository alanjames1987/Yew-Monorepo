import manifest from '../manifest.json';
import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
  IntegrationAvailability,
  asTaskError,
  ContentState,
  reservedCredential,
  TaskError,
  ContentExistenceChecker,
  CredentialRefresher,
  IntegrationLogger,
  ContentStateReader,
  IntegrationCredentials,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { crawlerLogs } from './crawler.log';
import { checkCrawlerAvailability } from './availability';
import {
  HEADLESS_CRAWLER_URL,
  HEADLESS_CRAWLER_TOKEN,
  HEADLESS_CRAWLER_PROXY_SERVER,
  HEADLESS_CRAWLER_PROXY_ROTATE_URL,
  HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN,
  HEADLESS_CRAWLER_ROTATE_ON_STATUS,
} from '../../../common/config/secrets';

export type CrawlerTaskType = 'start' | 'crawlPage';

export class CrawlerTaskPayload {
  url?: string;
  depth?: number;
  discoveredFrom?: string | null;

  constructor(config?: CrawlerTaskPayload) {
    this.url = config?.url;
    this.depth = config?.depth || 0;
    this.discoveredFrom = config?.discoveredFrom || null;
  }
}

export class CrawlerTask extends BaseTask {
  type: CrawlerTaskType;
  payload: CrawlerTaskPayload;

  constructor(type: CrawlerTaskType, payload: CrawlerTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

// Raw fields fetched for a crawled page, before mapping into the consistent
// BaseContent shape via toContent().
export interface CrawlerRawPage {
  url: string;
  canonicalUrl: string;
  title: string;
  html: string;
  statusCode: number;
  contentType: string;
  discoveredAt: string;
}

export class CrawlerTaskOutput extends BaseTaskOutput {
  id: string;
  content: BaseContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    // Omitted for a deleted: true output - a page that's gone carries no
    // content worth saving, just the id of the row to remove (see
    // ContentReconciliationService).
    content?: BaseContent;
    timestamp?: Date | null;
    searchableText?: string;
    deleted?: boolean;
  }) {
    super(config);
    this.id = config.id;
    this.content = config.content || {
      title: '',
      body: '',
      source: '',
      metadata: {},
      identities: [],
    };
    this.timestamp = config.timestamp ?? null;
    this.searchableText = config.searchableText || '';
  }
}

export class CrawlerTaskResult extends BaseTaskResult {
  output: CrawlerTaskOutput[];
  tasks?: CrawlerTask[];

  constructor(config?: CrawlerTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

const DEFAULT_MAX_DEPTH = 2;

/**
 * The form sends text, so "0" isn't falsy. 0, nothing and anything that
 * isn't a number are all the default: 0 would crawl only the seed page.
 */
export function parseMaxDepth(value: unknown): number {
  const depth = Math.floor(Number(value));
  return Number.isFinite(depth) && depth > 0 ? depth : DEFAULT_MAX_DEPTH;
}

export class CrawlerAuthCredentials extends BaseAuthCredentials {
  seedUrl: string;
  maxDepth: number;
  refreshMode: string;
  refreshIntervalMinutes: number;

  constructor(credentials: Partial<CrawlerAuthCredentials>) {
    super();
    this.seedUrl = credentials.seedUrl;
    this.maxDepth = parseMaxDepth(credentials.maxDepth);
    this.refreshMode = String(credentials.refreshMode || 'new_only');
    this.refreshIntervalMinutes = Number.isFinite(
      Number(credentials.refreshIntervalMinutes),
    )
      ? Number(credentials.refreshIntervalMinutes)
      : 1440;
  }
}

// HTML entities (e.g. &amp;, &#39;, &#x27;) show up raw in page titles
// pulled from a <title> tag via regex, since extractTitle() never parses
// the HTML - it only decodes the handful of entities common in real page
// titles (named ones plus numeric/hex), not the full HTML5 entity table.
const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const codePoint =
        entity[1] === 'x' || entity[1] === 'X'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      return Number.isFinite(codePoint)
        ? String.fromCodePoint(codePoint)
        : match;
    }
    const named = NAMED_HTML_ENTITIES[entity.toLowerCase()];
    return named ?? match;
  });
}

// URLs that are never page content, mostly MediaWiki machinery (nsO3KdNa).
// Following them makes the crawl endless: Special:Random redirects to a
// different page on every fetch (so it is never marked as seen) and is
// linked from every page's sidebar, and revision/diff/action URLs give
// every article an effectively endless set of variants.
const NON_CONTENT_QUERY_PARAMS = [
  'action',
  'oldid',
  'diff',
  'curid',
  'printable',
  'veaction',
  'returnto',
  'returntoquery',
];

function isNonContentUrl(url: URL): boolean {
  let pathname = url.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Malformed escape - check the raw path.
  }

  if (/(^|\/)api\.php$/i.test(pathname)) return true;
  if (/(^|\/)Special:/i.test(pathname)) return true;
  if (/^Special:/i.test(url.searchParams.get('title') || '')) return true;

  return NON_CONTENT_QUERY_PARAMS.some((param) => url.searchParams.has(param));
}

export class CrawlerIntegration extends BaseIntegration {
  // Needs the web crawler add-on - see BaseIntegration's
  // IntegrationAvailability and ./availability.ts.
  static checkAvailability(): Promise<IntegrationAvailability> {
    return checkCrawlerAvailability();
  }

  private refreshMode: 'new_only' | 'stale_only' | 'always';
  private refreshIntervalMinutes: number;

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    manifest?: Partial<IntegrationManifest>,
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
      this.logger.logWithContext(crawlerLogs.constructorCalled, {
        module: 'CrawlerIntegration',
        method: 'constructor',
        userIntegrationId,
        hasLogger: !!logger,
        hasProxyServer: !!HEADLESS_CRAWLER_PROXY_SERVER,
      });
    }

    const config = reservedCredential(credentials, '__config');
    this.refreshMode = this.parseRefreshMode(
      String(credentials.refreshMode || config.refreshMode || 'new_only'),
    );
    this.refreshIntervalMinutes = this.parsePositiveInt(
      credentials.refreshIntervalMinutes || config.refreshIntervalMinutes,
      1440,
    );
  }

  public async initialize(): Promise<void> {
    if (this.logger) {
      this.logger.logWithContext(crawlerLogs.initializeCalled, {
        module: 'CrawlerIntegration',
        method: 'initialize',
        userIntegrationId: this.userIntegrationId,
      });
      this.logger.logWithContext(crawlerLogs.initializeComplete, {
        module: 'CrawlerIntegration',
        method: 'initialize',
        userIntegrationId: this.userIntegrationId,
      });
    }
  }

  public async validateAuthentication(): Promise<boolean> {
    if (this.logger) {
      this.logger.logWithContext(crawlerLogs.validateAuthenticationCalled, {
        module: 'CrawlerIntegration',
        method: 'validateAuthentication',
        userIntegrationId: this.userIntegrationId,
      });
    }

    try {
      const seedUrl = String(this.getCredential('seedUrl') || '');
      const parsed = new URL(seedUrl);
      const isValid =
        parsed.protocol === 'http:' || parsed.protocol === 'https:';

      if (this.logger) {
        this.logger.logWithContext(
          crawlerLogs.validateAuthenticationSucceeded,
          {
            module: 'CrawlerIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
            seedUrl,
            isValid,
          },
        );
      }

      return isValid;
    } catch (error) {
      if (this.logger) {
        this.logger.errorWithContext(
          crawlerLogs.validateAuthenticationFailed.replace({
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'CrawlerIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
            errorMessage:
              error instanceof Error ? error.message : String(error),
          },
        );
      }
      return false;
    }
  }

  public async runTask(task: CrawlerTask): Promise<CrawlerTaskResult> {
    if (this.logger) {
      this.logger.logWithContext(
        crawlerLogs.runTaskReceived.replace({ taskType: task.type }),
        {
          module: 'CrawlerIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    if (task.type === 'start') {
      if (this.logger) {
        this.logger.logWithContext(crawlerLogs.runTaskRoutedStart, {
          module: 'CrawlerIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }

      const seedUrl = String(this.getCredential('seedUrl') || '');
      if (!seedUrl) {
        if (this.logger) {
          this.logger.warnWithContext(crawlerLogs.startMissingSeedUrl, {
            module: 'CrawlerIntegration',
            method: 'runTask',
            userIntegrationId: this.userIntegrationId,
          });
        }
        return new CrawlerTaskResult({ output: [], tasks: [] });
      }

      return new CrawlerTaskResult({
        output: [],
        tasks: [
          new CrawlerTask(
            'crawlPage',
            new CrawlerTaskPayload({
              url: seedUrl,
              depth: 0,
              discoveredFrom: null,
            }),
          ),
        ],
      });
    }

    if (task.type === 'crawlPage') {
      if (this.logger) {
        this.logger.logWithContext(crawlerLogs.runTaskRoutedCrawlPage, {
          module: 'CrawlerIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      return this.handleCrawlPage(task);
    }

    if (this.logger) {
      this.logger.warnWithContext(
        crawlerLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'CrawlerIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    return new CrawlerTaskResult({ output: [], tasks: [] });
  }

  /**
   * Map a raw crawled page into the consistent BaseContent shape. `body` is the
   * page's HTML with tags stripped to plain text (reusing the same stripping this
   * integration always did when building searchableText).
   */
  public toContent(raw: CrawlerRawPage): BaseContent {
    const strippedText = this.stripHtml(raw.html).slice(0, 10000);

    return {
      title: raw.title || raw.url,
      body: strippedText,
      source: raw.url,
      metadata: {
        canonicalUrl: raw.canonicalUrl,
        statusCode: raw.statusCode,
        contentType: raw.contentType,
        discoveredAt: raw.discoveredAt,
        html: raw.html,
      },
      identities: [], // no sender/recipient/participant concept for a crawled page
    };
  }

  /**
   * Searchable text = title/body (base default) plus source (the page's
   * own URL), so pages stay searchable by URL/path segments as they were before.
   */
  public toSearchableText(content: BaseContent): string {
    return [super.toSearchableText(content), content.source]
      .filter(Boolean)
      .join(' ')
      .trim()
      .slice(0, 10000);
  }

  private stripHtml(html: string): string {
    return (html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Asks yew-proxy for a new Tor identity (POST /rotate-identity). Never
   * throws: a failed rotation still lets the task retry, just through the
   * same exit (or the next scheduled rotation's).
   */
  protected async rotateProxyIdentity(statusCode: number): Promise<void> {
    const context = {
      module: 'CrawlerIntegration',
      method: 'rotateProxyIdentity',
      userIntegrationId: this.userIntegrationId,
      statusCode,
    };

    if (!HEADLESS_CRAWLER_PROXY_ROTATE_URL) {
      this.logger?.warnWithContext(
        crawlerLogs.proxyIdentityRotateSkipped.replace({ statusCode }),
        context,
      );
      return;
    }

    try {
      const response = await fetch(HEADLESS_CRAWLER_PROXY_ROTATE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN}`,
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(
          `yew-proxy returned ${response.status}: ${await response.text()}`,
        );
      }
      this.logger?.logWithContext(
        crawlerLogs.proxyIdentityRotated.replace({ statusCode }),
        context,
      );
    } catch (error) {
      const err = asTaskError(error);
      const message = err?.message || String(error);
      this.logger?.warnWithContext(
        crawlerLogs.proxyIdentityRotateFailed.replace({ error: message }),
        { ...context, errorMessage: message },
      );
    }
  }

  private sanitizeProxyServer(proxyServer: string): string {
    if (!proxyServer) {
      return '';
    }

    try {
      const parsed = new URL(proxyServer);
      return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}`;
    } catch {
      return '[configured]';
    }
  }

  /**
   * Fetches a page by asking headless-crawler to render it in a real
   * browser, rather than a raw fetch() - this is what lets Crawler handle
   * JS-rendered pages. `protected`, not `private`, purely so it stays a
   * clean, named seam for a future alternate fetch strategy - see
   * plans/crawler-headless-rendering-and-proxy.md.
   *
   * headless-crawler's own HTTP response is always 200 regardless of what
   * the target page returned - the target's real status/final URL come
   * back as X-Response-Code/X-Response-URL response headers instead
   * (confirmed against a real browserless/chrome instance), so those are
   * what get mapped onto the returned object's `status`/`url`, not
   * headless-crawler's own response.status.
   */
  protected async request(url: string): Promise<Response> {
    return this.fetchFromHeadlessCrawler(url, true);
  }

  private async fetchFromHeadlessCrawler(
    url: string,
    shouldLog: boolean,
  ): Promise<Response> {
    const renderUrl = new URL('/content', HEADLESS_CRAWLER_URL);
    if (HEADLESS_CRAWLER_TOKEN) {
      renderUrl.searchParams.set('token', HEADLESS_CRAWLER_TOKEN);
    }
    if (HEADLESS_CRAWLER_PROXY_SERVER) {
      renderUrl.searchParams.set(
        'launch',
        JSON.stringify({
          args: [`--proxy-server=${HEADLESS_CRAWLER_PROXY_SERVER}`],
        }),
      );
    }

    if (this.logger && shouldLog) {
      this.logger.logWithContext(
        crawlerLogs.renderRequestStarted.replace({ targetUrl: url }),
        {
          module: 'CrawlerIntegration',
          method: 'request',
          userIntegrationId: this.userIntegrationId,
          targetUrl: url,
          proxyEnabled: !!HEADLESS_CRAWLER_PROXY_SERVER,
          proxyServer: this.sanitizeProxyServer(HEADLESS_CRAWLER_PROXY_SERVER),
        },
      );
    }

    const upstream = await fetch(renderUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // gotoOptions is passed straight through to Puppeteer's page.goto().
      // Without it, browserless defaults to waitUntil: 'load' - the
      // initial document + synchronous resources only, not whatever a
      // client-rendered SPA does afterward (e.g. a router setting
      // document.title once hydration finishes). That race is invisible
      // on a single uncontended request but shows up under concurrent
      // crawl load: confirmed live against docs.yewsearch.com, where
      // most pages under crawl load came back with the generic shell
      // title instead of their real one. networkidle2 (allow up to 2
      // in-flight connections, not 0) avoids hanging forever on pages
      // with long-lived connections like analytics beacons.
      body: JSON.stringify({
        url,
        gotoOptions: { waitUntil: 'networkidle2' },
      }),
    });

    if (!upstream.ok) {
      const errorMessage = await upstream.text();
      if (this.logger && shouldLog) {
        this.logger.errorWithContext(
          crawlerLogs.renderRequestFailed.replace({
            targetUrl: url,
            error: errorMessage,
          }),
          errorMessage,
          {
            module: 'CrawlerIntegration',
            method: 'request',
            userIntegrationId: this.userIntegrationId,
            targetUrl: url,
            errorMessage,
            statusCode: upstream.status,
          },
        );
      }
      // Keep headless-crawler's own status on the error so the poller's
      // retry check sees it - its 429 means its queue is full (the
      // 2026-11-17 backfill lost ~50k pages to that), which is worth a
      // retry, not a straight failure. No proxy rotation here: the target
      // site never saw the request.
      const error: Error & TaskError = new Error(
        `headless-crawler request failed (${upstream.status}): ${errorMessage}`,
      );
      error.status = upstream.status;
      throw error;
    }

    const targetStatus =
      Number(upstream.headers.get('x-response-code')) || upstream.status;
    const targetUrl = upstream.headers.get('x-response-url') || url;
    const contentType = upstream.headers.get('content-type') || '';
    const html = await upstream.text();

    if (this.logger && shouldLog) {
      this.logger.logWithContext(
        crawlerLogs.renderRequestComplete.replace({
          targetUrl,
          statusCode: targetStatus,
        }),
        {
          module: 'CrawlerIntegration',
          method: 'request',
          userIntegrationId: this.userIntegrationId,
          targetUrl,
          statusCode: targetStatus,
        },
      );
    }

    return {
      status: targetStatus,
      url: targetUrl,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'content-type' ? contentType : null,
      },
      text: async () => html,
    } as unknown as Response;
  }

  private async handleCrawlPage(task: CrawlerTask): Promise<CrawlerTaskResult> {
    const output: CrawlerTaskOutput[] = [];
    const tasks: CrawlerTask[] = [];

    const seedUrl = String(this.getCredential('seedUrl') || '');
    const maxDepth = parseMaxDepth(this.getCredential('maxDepth'));
    const currentUrl = String(task.payload.url || '').trim();
    const depth = Number(task.payload.depth || 0);

    if (!seedUrl || !currentUrl) {
      if (this.logger) {
        this.logger.warnWithContext(crawlerLogs.crawlSkippedMissingUrl, {
          module: 'CrawlerIntegration',
          method: 'handleCrawlPage',
          userIntegrationId: this.userIntegrationId,
          seedUrl,
          currentUrl,
          depth,
        });
      }
      return new CrawlerTaskResult({ output, tasks });
    }

    if (this.logger) {
      this.logger.logWithContext(
        crawlerLogs.crawlPageStarted.replace({
          currentUrl,
          depth,
          seedUrl,
        }),
        {
          module: 'CrawlerIntegration',
          method: 'handleCrawlPage',
          userIntegrationId: this.userIntegrationId,
          seedUrl,
          currentUrl,
          depth,
          maxDepth,
        },
      );
    }

    const seed = new URL(seedUrl);
    const currentParsed = new URL(currentUrl);

    if (!this.isAllowedProtocol(currentParsed.protocol)) {
      if (this.logger) {
        this.logger.warnWithContext(
          crawlerLogs.crawlSkippedDisallowedProtocol.replace({
            protocol: currentParsed.protocol,
          }),
          {
            module: 'CrawlerIntegration',
            method: 'handleCrawlPage',
            userIntegrationId: this.userIntegrationId,
            currentUrl,
            protocol: currentParsed.protocol,
          },
        );
      }
      return new CrawlerTaskResult({ output, tasks });
    }

    // Strict same-host policy even for directly queued tasks.
    if (currentParsed.hostname.toLowerCase() !== seed.hostname.toLowerCase()) {
      if (this.logger) {
        this.logger.warnWithContext(
          crawlerLogs.crawlSkippedDisallowedHost.replace({
            currentHost: currentParsed.hostname,
            seedHost: seed.hostname,
          }),
          {
            module: 'CrawlerIntegration',
            method: 'handleCrawlPage',
            userIntegrationId: this.userIntegrationId,
            currentUrl,
            currentHost: currentParsed.hostname,
            seedHost: seed.hostname,
          },
        );
      }
      return new CrawlerTaskResult({ output, tasks });
    }

    const normalizedCurrentUrl = this.normalizeUrl(currentUrl);

    const existingCurrent = await this.getContentState([normalizedCurrentUrl]);
    const currentState = existingCurrent.get(normalizedCurrentUrl);
    if (!this.shouldFetch(currentState)) {
      if (this.logger) {
        const skipLog =
          currentState && this.refreshMode === 'new_only'
            ? crawlerLogs.crawlSkippedAlreadyFetched
            : crawlerLogs.crawlSkippedByRefreshPolicy;
        this.logger.logWithContext(
          skipLog.replace({
            normalizedUrl: normalizedCurrentUrl,
          }),
          {
            module: 'CrawlerIntegration',
            method: 'handleCrawlPage',
            userIntegrationId: this.userIntegrationId,
            normalizedUrl: normalizedCurrentUrl,
          },
        );
      }
      return new CrawlerTaskResult({ output, tasks });
    }

    let response: Response;
    try {
      response = await this.request(currentUrl);
    } catch (error) {
      const err = asTaskError(error);
      const wrapped: Error & TaskError & { cause?: unknown } = new Error(
        `Crawler request failed for ${currentUrl}: ${err?.message || 'unknown error'}`,
      );
      wrapped.code = err?.code;
      wrapped.status = err?.status;
      wrapped.cause = error;
      throw wrapped;
    }

    const statusCode = response.status;

    // The site is throttling or blocking this exit IP (N7LUdqgv): get a
    // fresh Tor identity, then fail the task as retryable so the poller
    // re-runs it with backoff through the new exit. The error page is never
    // saved as content.
    if (HEADLESS_CRAWLER_ROTATE_ON_STATUS.includes(statusCode)) {
      if (this.logger) {
        this.logger.warnWithContext(
          crawlerLogs.crawlRetryableStatus.replace({
            currentUrl,
            statusCode,
          }),
          {
            module: 'CrawlerIntegration',
            method: 'handleCrawlPage',
            userIntegrationId: this.userIntegrationId,
            currentUrl,
            statusCode,
          },
        );
      }
      await this.rotateProxyIdentity(statusCode);
      const error: Error & TaskError = new Error(
        `Crawler got status ${statusCode} for ${currentUrl}; retrying through a new proxy identity`,
      );
      error.status = statusCode;
      error.retryable = true;
      throw error;
    }

    // A previously-known page now reporting not-found is a direct,
    // first-hand delete signal - no content to build, no traversal to run
    // (there are no links worth following off a page that's gone). A URL
    // that 404s on its very first fetch (no `currentState`) is just
    // "nothing to crawl," not a delete - there was never a row to remove.
    if (statusCode === 404 && currentState) {
      if (this.logger) {
        this.logger.logWithContext(
          crawlerLogs.crawlDeleteDetected.replace({
            normalizedUrl: normalizedCurrentUrl,
            statusCode,
          }),
          {
            module: 'CrawlerIntegration',
            method: 'handleCrawlPage',
            userIntegrationId: this.userIntegrationId,
            normalizedUrl: normalizedCurrentUrl,
            statusCode,
          },
        );
      }
      return new CrawlerTaskResult({
        output: [
          new CrawlerTaskOutput({
            code: statusCode,
            id: normalizedCurrentUrl,
            deleted: true,
          }),
        ],
        tasks: [],
      });
    }

    const contentType = response.headers.get('content-type') || '';
    const html = await response.text();
    const canonicalUrl = this.normalizeUrl(response.url || currentUrl);
    const title = this.extractTitle(html);

    const raw: CrawlerRawPage = {
      url: response.url || currentUrl,
      canonicalUrl,
      title,
      html,
      statusCode,
      contentType,
      discoveredAt: new Date().toISOString(),
    };

    const content = this.toContent(raw);

    output.push(
      new CrawlerTaskOutput({
        code: statusCode,
        id: canonicalUrl,
        content,
        timestamp: new Date(),
        searchableText: this.toSearchableText(content),
      }),
    );

    if (this.logger) {
      this.logger.logWithContext(
        crawlerLogs.crawlOutputCreated.replace({
          canonicalUrl,
          statusCode,
        }),
        {
          module: 'CrawlerIntegration',
          method: 'handleCrawlPage',
          userIntegrationId: this.userIntegrationId,
          canonicalUrl,
          statusCode,
        },
      );
    }

    const isHtml = contentType.toLowerCase().includes('text/html');
    const canTraverse =
      statusCode >= 200 && statusCode < 300 && isHtml && depth < maxDepth;

    if (!canTraverse) {
      if (this.logger) {
        this.logger.logWithContext(
          crawlerLogs.crawlNoTraversal.replace({
            canonicalUrl,
            statusCode,
            contentType,
            depth,
            maxDepth,
          }),
          {
            module: 'CrawlerIntegration',
            method: 'handleCrawlPage',
            userIntegrationId: this.userIntegrationId,
            canonicalUrl,
            statusCode,
            contentType,
            depth,
            maxDepth,
          },
        );
      }
      return new CrawlerTaskResult({ output, tasks });
    }

    const links = this.extractLinks(html);
    if (this.logger) {
      this.logger.logWithContext(
        crawlerLogs.crawlCandidateLinksCollected.replace({
          candidateCount: links.length,
          currentUrl,
        }),
        {
          module: 'CrawlerIntegration',
          method: 'handleCrawlPage',
          userIntegrationId: this.userIntegrationId,
          currentUrl,
          candidateCount: links.length,
        },
      );
    }

    const candidates = new Set<string>();

    for (const href of links) {
      const resolved = this.resolveUrl(href, response.url || currentUrl);
      if (!resolved) {
        continue;
      }

      if (!this.isAllowedProtocol(resolved.protocol)) {
        continue;
      }

      // strict same-host policy: no subdomains
      if (resolved.hostname.toLowerCase() !== seed.hostname.toLowerCase()) {
        continue;
      }

      if (isNonContentUrl(resolved)) {
        continue;
      }

      candidates.add(this.normalizeUrl(resolved.toString()));
    }

    const candidateIds = Array.from(candidates);
    const existingCandidates = await this.getContentState(candidateIds);

    const unseenCandidates: string[] = [];
    for (const candidate of candidateIds) {
      const state = existingCandidates.get(candidate);
      if (!this.shouldFetch(state)) {
        continue;
      }

      unseenCandidates.push(candidate);
      tasks.push(
        new CrawlerTask(
          'crawlPage',
          // No discoveredFrom: the polling producer's job id is a hash of
          // the payload, so carrying the referring page made the same URL a
          // "new" task for every page that linked to it, defeating the
          // live-task dedup (ajoKcXCf). With { url, depth } only, concurrent
          // discoveries of a URL collapse onto one queued job.
          new CrawlerTaskPayload({
            url: candidate,
            depth: depth + 1,
          }),
        ),
      );
    }

    if (this.logger) {
      this.logger.logWithContext(
        crawlerLogs.crawlCandidateLinksFiltered.replace({
          candidateCount: candidateIds.length,
          unseenCount: unseenCandidates.length,
        }),
        {
          module: 'CrawlerIntegration',
          method: 'handleCrawlPage',
          userIntegrationId: this.userIntegrationId,
          candidateCount: candidateIds.length,
          unseenCount: unseenCandidates.length,
        },
      );
      this.logger.logWithContext(
        crawlerLogs.crawlTasksCreated.replace({
          taskCount: tasks.length,
          currentUrl,
        }),
        {
          module: 'CrawlerIntegration',
          method: 'handleCrawlPage',
          userIntegrationId: this.userIntegrationId,
          currentUrl,
          taskCount: tasks.length,
        },
      );
      this.logger.logWithContext(
        crawlerLogs.crawlPageComplete.replace({
          canonicalUrl,
          outputCount: output.length,
          taskCount: tasks.length,
        }),
        {
          module: 'CrawlerIntegration',
          method: 'handleCrawlPage',
          userIntegrationId: this.userIntegrationId,
          canonicalUrl,
          outputCount: output.length,
          taskCount: tasks.length,
        },
      );
    }

    return new CrawlerTaskResult({ output, tasks });
  }

  private normalizeUrl(value: string): string {
    const url = new URL(value);

    url.protocol = url.protocol.toLowerCase();
    url.hostname = url.hostname.toLowerCase();
    url.hash = '';

    if (
      (url.protocol === 'http:' && url.port === '80') ||
      (url.protocol === 'https:' && url.port === '443')
    ) {
      url.port = '';
    }

    const normalizedPathname =
      (url.pathname || '/').replace(/\/+/g, '/').replace(/\/$/, '') || '/';

    url.pathname = normalizedPathname.startsWith('/')
      ? normalizedPathname
      : `/${normalizedPathname}`;

    const entries = Array.from(url.searchParams.entries()).sort((a, b) => {
      if (a[0] !== b[0]) {
        return a[0].localeCompare(b[0]);
      }

      return a[1].localeCompare(b[1]);
    });

    url.search = '';
    for (const [key, val] of entries) {
      url.searchParams.append(key, val);
    }

    return url.toString();
  }

  private extractTitle(html: string): string {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!titleMatch) {
      return '';
    }
    return decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim());
  }

  private extractLinks(html: string): string[] {
    const links: string[] = [];

    const regex = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let match: RegExpExecArray | null = regex.exec(html);

    while (match) {
      const href = match[1] || match[2] || match[3];
      if (href) {
        // hrefs are HTML attribute values, so `&amp;` in the markup means a
        // literal `&` in the URL. Without decoding, `?a=1&amp;b=2` resolves
        // to a junk `?a=1&amp%3Bb=2` URL - a distinct, broken page that
        // often links to more junk (dYqHazND).
        links.push(decodeHtmlEntities(href.trim()));
      }

      match = regex.exec(html);
    }

    return links;
  }

  private resolveUrl(href: string, baseUrl: string): URL | null {
    try {
      return new URL(href, baseUrl);
    } catch {
      return null;
    }
  }

  private isAllowedProtocol(protocol: string): boolean {
    const lower = protocol.toLowerCase();
    return lower === 'http:' || lower === 'https:';
  }

  private parseRefreshMode(
    rawValue: string,
  ): 'new_only' | 'stale_only' | 'always' {
    const value = String(rawValue || '')
      .trim()
      .toLowerCase();
    if (value === 'always' || value === 'stale_only') {
      return value;
    }
    return 'new_only';
  }

  private parsePositiveInt(value: unknown, fallback: number): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return fallback;
    }
    return Math.max(1, Math.floor(parsed));
  }

  private shouldFetch(state: ContentState | undefined): boolean {
    if (!state) {
      return true;
    }

    // Force re-sync: re-fetch every URL this run reaches, ignoring
    // refreshMode (new_only would otherwise skip every already-known page).
    if (this.forceRefetch) {
      return true;
    }

    if (this.refreshMode === 'always') {
      return true;
    }

    if (this.refreshMode === 'new_only') {
      return false;
    }

    const timestamp = state.externalTimestamp || state.createdAt;
    if (!timestamp) {
      return true;
    }

    const ageMs = Date.now() - new Date(timestamp).getTime();
    return ageMs >= this.refreshIntervalMinutes * 60 * 1000;
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: CrawlerIntegration,
  };
};
