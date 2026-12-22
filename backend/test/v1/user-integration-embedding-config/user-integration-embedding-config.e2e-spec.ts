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

import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';
import { UserIntegrationContentService } from '../../../src/v1/user-integration-content/user-integration-content.service';
import { EmbeddingReindexProducer } from '../../../src/v1/user-integration-embedding-config/embedding-reindex.producer';
import { EmbeddingReindexQueue } from '../../../src/v1/user-integration-embedding-config/embedding-reindex.queue';

// Creating an embedding config calls embedQuery("ok") and provisions an
// index (fake OpenAI provider, see test/util/fake-llm-server.ts) - same
// setup as embedding-config.e2e-spec.ts. No real OpenSearch in this
// environment, so index calls are stubbed and asserted on instead.
//
// Reindexing is queued (EmbeddingReindexProducer -> EmbeddingReindexQueue,
// Hatchet since UVNgEs2U) rather than run synchronously inline in the
// request - see plans/ for the reasoning. There is no Hatchet engine in CI,
// so the queue's add() is replaced with one that runs the real registered
// handler (EmbeddingReindexProcessor) in-process - the producer, processor,
// page chaining and indexer are all real. Most tests here assert
// the enqueue happened (fast, synchronous from the request's point of
// view); the last test seeds real content and waits for the queued job to
// actually process it, proving the paginated path genuinely runs end to
// end, not just that the enqueue call was made.
async function waitFor(
  check: () => boolean,
  timeoutMs = 5000,
  intervalMs = 50,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  if (!check()) {
    throw new Error(`waitFor() timed out after ${timeoutMs}ms`);
  }
}

describe('UserIntegrationEmbeddingConfigController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let llm: FakeLlmServer;
  let embeddingConfigId: string;
  let userIntegrationId: string;
  let enqueueReindex: jest.SpyInstance;
  let indexChunks: jest.SpyInstance;

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    options = await App.init();
    app = options.app;

    const openSearchService = app.get(EmbeddingOpenSearchService);
    jest
      .spyOn(openSearchService, 'provisionIndex')
      .mockResolvedValue(undefined);
    jest.spyOn(openSearchService, 'deleteIndex').mockResolvedValue(undefined);
    jest
      .spyOn(openSearchService, 'deleteChunksByContentId')
      .mockResolvedValue(undefined);
    indexChunks = jest
      .spyOn(openSearchService, 'indexChunks')
      .mockResolvedValue(undefined);

    const producer = app.get(EmbeddingReindexProducer);
    enqueueReindex = jest.spyOn(producer, 'enqueueReindex');

    // In-process stand-in for the Hatchet engine (see the note at the top).
    const queue = app.get(EmbeddingReindexQueue);
    jest
      .spyOn(queue, 'add')
      .mockImplementation(async (data: any, jobId: string) => {
        const handler = (queue as any).handler;
        setImmediate(() => {
          handler?.({ id: jobId, data }).catch(() => undefined);
        });
        return { id: jobId, queued: true };
      });

    await App.clearDatabase();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await App.clearDatabase();
    await App.close();
    await llm.close();
  });

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = values.cookie;
    enqueueReindex.mockClear();
    indexChunks.mockClear();

    const configResponse = await request(app.getHttpServer())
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
    embeddingConfigId = configResponse.body.result.id;

    const integrationResponse = await request(app.getHttpServer())
      .post('/v1/user-integration')
      .set('Cookie', cookie)
      .send({
        integrationDomain: 'hello-world',
        credentials: {},
      })
      .expect(201);
    userIntegrationId = integrationResponse.body.result.id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('POST /v1/user-integration-embedding-config', () => {
    it('(success) attaches the config and queues a reindex of the integration', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user-integration-embedding-config')
        .set('Cookie', cookie)
        .send({ userIntegrationId, embeddingConfigId })
        .expect(201);

      expect(response.body.result.userIntegrationId).toBe(userIntegrationId);
      expect(enqueueReindex).toHaveBeenCalledWith(userIntegrationId);
    });

    it('(success) still returns the attachment when queuing the reindex fails', async () => {
      enqueueReindex.mockRejectedValueOnce(new Error('enqueue blew up'));

      const response = await request(app.getHttpServer())
        .post('/v1/user-integration-embedding-config')
        .set('Cookie', cookie)
        .send({ userIntegrationId, embeddingConfigId })
        .expect(201);

      expect(response.body.result.userIntegrationId).toBe(userIntegrationId);

      const rows = await options.dataSource.query(
        'SELECT id FROM user_integration_embedding_config WHERE user_integration_id = $1',
        [userIntegrationId],
      );
      expect(rows).toHaveLength(1);
    });
  });

  describe('POST /v1/user-integration-embedding-config/reindex/:userIntegrationId', () => {
    it('(success) queues a reindex and returns immediately, without waiting for it to run', async () => {
      const response = await request(app.getHttpServer())
        .post(
          `/v1/user-integration-embedding-config/reindex/${userIntegrationId}`,
        )
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.queued).toBe(true);
      expect(enqueueReindex).toHaveBeenCalledWith(userIntegrationId);
    });

    it("(error) 404s for an integration that is not the caller's", async () => {
      await request(app.getHttpServer())
        .post(
          '/v1/user-integration-embedding-config/reindex/00000000-0000-0000-0000-000000000000',
        )
        .set('Cookie', cookie)
        .expect(404);
    });
  });

  // Real end-to-end proof the queued job actually processes content, not
  // just that the enqueue call happened - seeds a real content row
  // directly (bypassing a real poll cycle, which is out of scope here),
  // attaches the config for real (not against a mocked producer this
  // time), and waits for the real in-process Bull worker to pick up the
  // job and call indexChunks - proving the page-based path genuinely runs,
  // not only that EmbeddingReindexProducer.enqueueReindex was called.
  it('actually reindexes existing content once the queued job runs', async () => {
    const contentService = app.get(UserIntegrationContentService);
    // The real Bull worker, a real paginated DB query, and a real HTTP
    // call to the fake LLM server all run here - comfortably under 300ms
    // in isolation, but this suite's --runInBand run compiles dozens of
    // full AppModule instances in one long-lived process, and the GC/
    // event-loop pressure that builds up by the time later files run can
    // push this well past the previous 5000ms limit (which left no
    // margin over Jest's own default test timeout). Confirmed via an
    // isolated single-file run (226ms) vs. the full-suite run (timed
    // out) - not a broken queue/processor wiring issue.
    const userIntegration = await request(app.getHttpServer())
      .get(`/v1/user-integration/${userIntegrationId}`)
      .set('Cookie', cookie)
      .expect(200);
    const userId = userIntegration.body.result.userId;

    await contentService.createOne({
      userId,
      userIntegrationId,
      integrationDomain: 'hello-world',
      integrationVersion: '1.0.0',
      content: {
        title: 'Test content',
        summary: 'Test content',
        body: 'Some real body text to embed, padded out well past the minimum embeddable length so the real chunk-and-index path actually executes in this test.',
        source: '',
        metadata: {},
      },
      externalId: 'content-1',
      externalTimestamp: null,
      searchableText:
        'Some real body text to embed, padded out well past the minimum embeddable length so the real chunk-and-index path actually executes in this test.',
    });

    await request(app.getHttpServer())
      .post('/v1/user-integration-embedding-config')
      .set('Cookie', cookie)
      .send({ userIntegrationId, embeddingConfigId })
      .expect(201);

    await waitFor(() => indexChunks.mock.calls.length > 0, 20000);

    expect(indexChunks).toHaveBeenCalledWith(
      embeddingConfigId,
      expect.arrayContaining([
        expect.objectContaining({
          userIntegrationId,
          chunkText: expect.any(String),
        }),
      ]),
    );
  }, 25000);
});
