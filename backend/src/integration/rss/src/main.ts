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
import { sendRequest, toApiError } from '../../_base/http';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import { Article, Feed, hash, parseFeed } from './feed';
import { rssLogs } from './rss.log';

// Far larger than any real feed
const MAX_FEED_BYTES = 20 * 1024 * 1024;
// Spaces, or a comma followed by what looks like the start of an address
const FEED_URL_SEPARATOR =
  /\s+|,(?=\s*(?:https?:\/\/|[\w-]+(?:\.[\w-]+)+(?:[/:?#,]|$)))/i;

export type RssTaskType = 'start' | 'readFeed';

export class RssTask extends BaseTask<{ feedUrl?: string }> {
  type: RssTaskType;

  constructor(type: RssTaskType, payload: { feedUrl?: string } = {}) {
    super({ type, payload });
    this.type = type;
  }
}

/** What a server said about the feed last time, so it can answer "same". */
interface FeedState {
  etag?: string | null;
  lastModified?: string | null;
}

export class RssTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: RssTask[];
  syncState?: Record<string, FeedState | null>;

  constructor(config: Partial<RssTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export interface RssRawArticle {
  article: Article;
  feedTitle: string;
  feedUrl: string;
}

export class RssIntegration extends BaseIntegration {
  private feedUrls: string[];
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
    this.feedUrls = parseFeedUrls(credentials.feedUrls);
    this.syncState = reservedCredential(credentials, '__syncState');
  }

  /** Feeds need no login, so this checks that each one can be read. */
  public async validateAuthentication(): Promise<boolean> {
    try {
      for (const feedUrl of this.feedUrls) {
        const response = await requestFeed(feedUrl);
        parseFeed(await response.text(), withoutLogin(feedUrl));
      }
      return this.feedUrls.length > 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        rssLogs.authenticationValidationFailed.replace({ error: message }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: RssTask): Promise<RssTaskResult> {
    this.logger?.logWithContext(
      rssLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'readFeed') {
      return this.readFeed(task.payload.feedUrl);
    }
    this.logger?.warnWithContext(
      rssLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new RssTaskResult();
  }

  public toContent(raw: RssRawArticle): BaseContent {
    const { article, feedTitle, feedUrl } = raw;
    return {
      title: article.title,
      body: article.text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: article.url ?? feedUrl,
      metadata: {
        feedTitle,
        feedUrl,
        authors: article.authors,
        categories: article.categories,
        publishedDate: article.publishedAt?.toISOString() ?? null,
        // Feeds rarely say when an article was edited
        contentHash: hash(`${article.title}\n${article.url}\n${article.text}`),
      },
      identities: article.authors.map((author) => {
        return { value: author.toLowerCase(), role: 'sender' };
      }),
    };
  }

  /** Adds the feed's name, authors and categories. */
  public toSearchableText(content: BaseContent): string {
    const { feedTitle, authors, categories } = content.metadata;
    return [
      super.toSearchableText(content),
      feedTitle,
      ...(authors as string[]),
      ...(categories as string[]),
    ].join(' ');
  }

  private async start(): Promise<RssTaskResult> {
    // Feeds that were taken off the list
    const chosenHashes = new Set(this.feedUrls.map(feedHashOf));
    const output: BaseTaskOutput[] = [];
    const syncState: Record<string, null> = {};
    for (const [feedHash, state] of Object.entries(this.syncState)) {
      if (state && !chosenHashes.has(feedHash)) {
        const ids = await this.getKnownExternalIds(`rss:${feedHash}:`);
        ids.forEach((id) => {
          output.push(new BaseTaskOutput({ code: 200, id, deleted: true }));
        });
        syncState[feedHash] = null;
      }
    }

    return new RssTaskResult({
      output,
      syncState,
      tasks: this.feedUrls.map((feedUrl) => {
        return new RssTask('readFeed', { feedUrl });
      }),
    });
  }

  /**
   * Saves the new and changed articles. A feed only holds the latest ones,
   * so an article that's no longer in it stays searchable.
   */
  private async readFeed(feedUrl: string): Promise<RssTaskResult> {
    const feedHash = feedHashOf(feedUrl);
    const lastState = this.forceRefetch
      ? null
      : (this.syncState[feedHash] as FeedState | null);
    const response = await requestFeed(feedUrl, lastState);
    if (response.status === 304) {
      this.logger?.logWithContext(
        rssLogs.feedUnchanged.replace({ feedUrl: withoutLogin(feedUrl) }),
        this.logContext('readFeed'),
      );
      return new RssTaskResult();
    }

    const address = withoutLogin(feedUrl);
    const feed = parseFeed(await response.text(), address);
    const output = await this.changedArticles(feed, address, feedHash);
    this.logger?.logWithContext(
      rssLogs.feedRead.replace({
        feedUrl: address,
        articleCount: feed.articles.length,
        changedCount: output.length,
      }),
      this.logContext('readFeed'),
    );
    return new RssTaskResult({
      output,
      syncState: {
        [feedHash]: {
          etag: response.headers.get('etag'),
          lastModified: response.headers.get('last-modified'),
        },
      },
    });
  }

  private async changedArticles(
    feed: Feed,
    feedUrl: string,
    feedHash: string,
  ): Promise<BaseTaskOutput[]> {
    // By id, because a feed can list an article twice
    const contentById = new Map<string, BaseContent>();
    const timestamps = new Map<string, Date>();
    feed.articles.forEach((article) => {
      const id = `rss:${feedHash}:${hash(article.id)}`;
      contentById.set(
        id,
        this.toContent({
          article,
          feedTitle: feed.title,
          feedUrl,
        }),
      );
      timestamps.set(id, article.publishedAt);
    });

    const savedStates = await this.getContentState([...contentById.keys()]);
    return [...contentById]
      .filter(([id, content]) => {
        const saved = savedStates.get(id);
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).contentHash !==
            content.metadata.contentHash
        );
      })
      .map(([id, content]) => {
        return new BaseTaskOutput({
          code: 200,
          id,
          // Without a date, keep the day the article was first seen
          timestamp:
            timestamps.get(id) ??
            savedStates.get(id)?.externalTimestamp ??
            new Date(),
          content,
          searchableText: this.toSearchableText(content),
        });
      });
  }

  private logContext(method: string) {
    return {
      module: RssIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

/** Asks for a feed. The answer is a 304 when it hasn't changed. */
async function requestFeed(
  feedUrl: string,
  lastState?: FeedState | null,
): Promise<Response> {
  const url = new URL(feedUrl);
  const headers: Record<string, string> = {
    // Some sites refuse requests that don't say what they are
    'User-Agent': 'YewSearch (feed reader)',
    Accept:
      'application/rss+xml, application/atom+xml, application/feed+json, application/xml, application/json, text/xml, */*;q=0.5',
  };
  if (url.username) {
    // fetch() refuses an address with a login in it
    const login = `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`;
    headers.Authorization = `Basic ${Buffer.from(login).toString('base64')}`;
  }
  if (lastState?.etag) {
    headers['If-None-Match'] = lastState.etag;
  }
  if (lastState?.lastModified) {
    headers['If-Modified-Since'] = lastState.lastModified;
  }

  const response = await sendRequest(
    url.hostname,
    withoutLogin(feedUrl),
    { headers },
    MAX_FEED_BYTES,
  );
  if (!response.ok && response.status !== 304) {
    throw await toApiError(url.hostname, response);
  }
  return response;
}

function withoutLogin(feedUrl: string): string {
  const url = new URL(feedUrl);
  url.username = '';
  url.password = '';
  return url.href;
}

/**
 * Names a feed in ids and the sync state. Without the login, so changing a
 * password doesn't index the feed again as a new one.
 */
function feedHashOf(feedUrl: string): string {
  const { username, password } = new URL(feedUrl);
  return hash(username || password ? withoutLogin(feedUrl) : feedUrl);
}

/**
 * Addresses are split on spaces, new lines and commas. An address can have
 * a comma in it, so a comma only splits when an address starts after it.
 */
function parseFeedUrls(value: unknown): string[] {
  const urls = String(value ?? '')
    .split(FEED_URL_SEPARATOR)
    .map((url) => {
      return url.replace(/^,+|,+$/g, '');
    })
    .filter(Boolean)
    .map((url) => {
      return /^https?:\/\//i.test(url) ? url : `https://${url}`;
    });
  return [...new Set(urls)];
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: RssIntegration,
  };
};
