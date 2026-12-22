import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';

import {
  FAKE_LLM_API_KEY,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';

import {
  FakeHeadlessCrawlerServer,
  startFakeHeadlessCrawlerServer,
} from '../../util/fake-headless-crawler-server';

import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';
import { OpenSearchContentService } from '../../../src/v1/user-integration-content/opensearch-content.service';
import { UserIntegrationService } from '../../../src/v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../../src/v1/user-integration-content/user-integration-content.service';
import { IntegrationLoaderService } from '../../../src/common/integration-loader/integration-loader.service';
import { PollingService } from '../../../src/integration/_polling/polling.service';
import { UserIntegrationContentLookup } from '../../../src/integration/_polling/content-lookup';
import {
  CrawlerIntegration,
  CrawlerTask,
  CrawlerTaskPayload,
} from '../../../src/integration/crawler/src/main';

/**
 * Exercises the real update/delete reconciliation pipeline for the crawler
 * end to end: a real (disposable) headless-crawler render service
 * (fake-headless-crawler-server.ts) - not a mocked client call, so
 * CrawlerIntegration's real fetch() to the render endpoint, and its
 * X-Response-Code/X-Response-URL header parsing, all run for real - a real
 * Postgres write path through PollingService -> ContentReconciliationService,
 * and real embedding generation via fake-llm-server.ts. OpenSearch is not
 * available in this e2e environment, same gap ftp-reconciliation.e2e-spec.ts
 * and embedding-config.e2e-spec.ts already work around - its writes are
 * stubbed and asserted on instead of hitting a real index.
 *
 * `HEADLESS_CRAWLER_URL` is read once, at module load time, by
 * backend/src/common/config/secrets.ts - NOT a per-task runtime credential
 * the way FTP's server address is. This file's own static imports (e.g.
 * `App` from util/app.module, which pulls in the whole Nest module graph)
 * resolve secrets.ts, and so capture this value, before any runtime code in
 * this file - including a `process.env` assignment in `beforeAll` - ever
 * gets a chance to run. So this fake server binds to a fixed port (3030)
 * rather than a dynamically-assigned one, matching `.env.test`/
 * `.env.test.example` and the GitHub Actions e2e workflow's own env block -
 * see fake-headless-crawler-server.ts's file-level comment for the full
 * explanation.
 *
 * Same no-Bull/Redis convention as ftp-reconciliation.e2e-spec.ts -
 * `runSyncPass` is a direct mirror of what PollingProcessor.handleTask does
 * per task, just without Bull in between.
 */
describe('Crawler update/delete reconciliation (e2e)', () => {
  const SEED_URL = 'https://crawler-test.example/page';

  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let llm: FakeLlmServer;
  let crawler: FakeHeadlessCrawlerServer;

  let indexOneSpy: jest.SpyInstance;
  let deleteOneSpy: jest.SpyInstance;
  let indexChunksSpy: jest.SpyInstance;
  let deleteChunksSpy: jest.SpyInstance;

  let pollingService: PollingService;
  let userIntegrationService: UserIntegrationService;
  let userIntegrationContentService: UserIntegrationContentService;
  let integrationLoaderService: IntegrationLoaderService;

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    crawler = await startFakeHeadlessCrawlerServer();

    options = await App.init();
    app = options.app;

    const embeddingOpenSearchService = app.get(EmbeddingOpenSearchService);
    jest
      .spyOn(embeddingOpenSearchService, 'provisionIndex')
      .mockResolvedValue(undefined);
    jest
      .spyOn(embeddingOpenSearchService, 'deleteIndex')
      .mockResolvedValue(undefined);
    indexChunksSpy = jest
      .spyOn(embeddingOpenSearchService, 'indexChunks')
      .mockResolvedValue(undefined);
    deleteChunksSpy = jest
      .spyOn(embeddingOpenSearchService, 'deleteChunksByContentId')
      .mockResolvedValue(undefined);

    const openSearchContentService = app.get(OpenSearchContentService);
    indexOneSpy = jest
      .spyOn(openSearchContentService, 'indexOne')
      .mockResolvedValue(undefined);
    deleteOneSpy = jest
      .spyOn(openSearchContentService, 'deleteOne')
      .mockResolvedValue(undefined);

    pollingService = app.get(PollingService);
    userIntegrationService = app.get(UserIntegrationService);
    userIntegrationContentService = app.get(UserIntegrationContentService);
    integrationLoaderService = app.get(IntegrationLoaderService);

    await App.clearDatabase();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await App.clearDatabase();
    await App.close();
    await llm.close();
    await crawler.close();
  });

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = values.cookie;
    indexOneSpy.mockClear();
    deleteOneSpy.mockClear();
    indexChunksSpy.mockClear();
    deleteChunksSpy.mockClear();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  async function runSyncPass(userIntegrationId: string): Promise<void> {
    const userIntegration =
      await userIntegrationService.readOnePolling(userIntegrationId);
    const integrationVersion =
      integrationLoaderService.get('crawler')?.manifest.version ?? 'unknown';

    const contentLookup = new UserIntegrationContentLookup(
      userIntegrationContentService,
      userIntegrationId,
    );

    const integration = new CrawlerIntegration(
      userIntegration.credentials as any,
      contentLookup.exists,
      undefined,
      userIntegrationId,
      undefined,
      contentLookup.readStates,
    );

    const queue: CrawlerTask[] = [
      new CrawlerTask('start', new CrawlerTaskPayload()),
    ];

    while (queue.length > 0) {
      const task = queue.shift() as CrawlerTask;
      const result = await integration.runTask(task);
      if (result.output.length > 0) {
        await pollingService.saveOutput(
          userIntegrationId,
          integrationVersion,
          result.output,
        );
      }
      if (result.tasks?.length) {
        queue.push(...result.tasks);
      }
    }
  }

  async function createCrawlerIntegration(
    overrides: Record<string, any> = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/user-integration')
      .set('Cookie', cookie)
      .send({
        integrationDomain: 'crawler',
        credentials: {
          seedUrl: SEED_URL,
          maxDepth: 2,
          // 'always' makes update/delete detection deterministic - every
          // known page is re-fetched and diffed every sync pass, same
          // reasoning as FTP's e2e test.
          refreshMode: 'always',
          ...overrides,
        },
      })
      .expect(201);
    return response.body.result.id;
  }

  async function createEmbeddingConfig(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', cookie)
      .send({
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: 'fake-embedding',
        baseUrl: `${llm.url}/v1`,
        name: 'Fake embeddings',
      })
      .expect(201);
    return response.body.result.id;
  }

  async function attachEmbeddingConfig(
    userIntegrationId: string,
    embeddingConfigId: string,
  ): Promise<void> {
    await request(app.getHttpServer())
      .post('/v1/user-integration-embedding-config')
      .set('Cookie', cookie)
      .send({ userIntegrationId, embeddingConfigId })
      .expect(201);
  }

  it('creates content and embeddings for a new page on the first sync', async () => {
    // Body text must clear MIN_EMBEDDABLE_BODY_LENGTH (120 chars, see
    // embedding-indexer.service.ts) so this test's indexChunks assertion
    // actually exercises that path - unlike the other tests below, which
    // don't assert on indexChunks and can stay short.
    crawler.setPage(SEED_URL, {
      status: 200,
      html: '<html><head><title>Page one</title></head><body>version one, padded out well past the minimum embeddable length so the real chunk-and-index path actually executes in this test.</body></html>',
    });

    const userIntegrationId = await createCrawlerIntegration();
    const embeddingConfigId = await createEmbeddingConfig();
    await attachEmbeddingConfig(userIntegrationId, embeddingConfigId);

    await runSyncPass(userIntegrationId);

    const rows = await options.dataSource.query(
      'SELECT external_id, deleted_at FROM user_integration_content WHERE user_integration_id = $1',
      [userIntegrationId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].external_id).toBe(SEED_URL);
    expect(rows[0].deleted_at).toBeNull();
    expect(indexOneSpy).toHaveBeenCalledTimes(1);
    expect(indexChunksSpy).toHaveBeenCalled();
  });

  it('updates a changed page in place on the next sync instead of creating a new row', async () => {
    crawler.setPage(SEED_URL, {
      status: 200,
      html: '<html><head><title>Page one</title></head><body>version one</body></html>',
    });
    const userIntegrationId = await createCrawlerIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, SEED_URL],
    );
    expect(before).toHaveLength(1);

    crawler.setPage(SEED_URL, {
      status: 200,
      html: '<html><head><title>Page one</title></head><body>version two, now different</body></html>',
    });
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, SEED_URL],
    );
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(before[0].id);
    // stripHtml removes tag markup, not tag text content, so the <title>
    // text survives into body too alongside the actual body text.
    expect(after[0].content.body).toBe('Page one version two, now different');
  });

  it('soft-deletes a page that starts returning 404 on the next sync', async () => {
    crawler.setPage(SEED_URL, {
      status: 200,
      html: '<html><head><title>Page one</title></head><body>will be removed</body></html>',
    });
    const userIntegrationId = await createCrawlerIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, SEED_URL],
    );
    expect(before[0].deleted_at).toBeNull();

    // No canned page registered -> the fake server answers 404 by default,
    // same way fake-ftp-server's removeFile simulates a vanished file.
    crawler.removePage(SEED_URL);
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, SEED_URL],
    );
    expect(after[0].deleted_at).not.toBeNull();
    expect(deleteOneSpy).toHaveBeenCalled();
  });
});
