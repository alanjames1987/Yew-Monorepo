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
import { EmbeddingReindexProducer } from '../../../src/v1/user-integration-embedding-config/embedding-reindex.producer';
import { EmbeddingReindexQueue } from '../../../src/v1/user-integration-embedding-config/embedding-reindex.queue';

// Embedding configs marked Always Apply are attached automatically to every
// integration created from then on (WlzkqLpl). Future only: toggling the
// flag never adds or removes attachments on existing integrations.
//
// Same environment as user-integration-embedding-config.e2e-spec.ts: a
// fake OpenAI provider for config validation, stubbed OpenSearch index
// calls, and no Hatchet engine - the queue's add() is a no-op here, since
// these tests only assert that a reindex was queued, not that it ran.
describe('Always Apply embedding configs (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let llm: FakeLlmServer;
  let enqueueReindex: jest.SpyInstance;

  async function createConfig(
    body: Record<string, unknown> = {},
    as = cookie,
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', as)
      .send({
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: 'fake-embedding',
        baseUrl: `${llm.url}/v1`,
        name: 'Fake embeddings',
        ...body,
      })
      .expect(201);
    return response.body.result.id;
  }

  async function createIntegration(as = cookie): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/user-integration')
      .set('Cookie', as)
      .send({ integrationDomain: 'hello-world', credentials: {} })
      .expect(201);
    return response.body.result.id;
  }

  async function attachedConfigIds(userIntegrationId: string) {
    const rows: { embedding_config_id: string }[] =
      await options.dataSource.query(
        'SELECT embedding_config_id FROM user_integration_embedding_config WHERE user_integration_id = $1 AND deleted_at IS NULL',
        [userIntegrationId],
      );
    return rows.map((row) => row.embedding_config_id).sort();
  }

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    options = await App.init();
    app = options.app;

    const openSearchService = app.get(EmbeddingOpenSearchService);
    jest
      .spyOn(openSearchService, 'provisionIndex')
      .mockResolvedValue(undefined);
    jest.spyOn(openSearchService, 'deleteIndex').mockResolvedValue(undefined);

    enqueueReindex = jest.spyOn(
      app.get(EmbeddingReindexProducer),
      'enqueueReindex',
    );
    jest
      .spyOn(app.get(EmbeddingReindexQueue), 'add')
      .mockImplementation(async (_data: any, jobId: string) => ({
        id: jobId,
        queued: true,
      }));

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
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  it('(success) a new config is not Always Apply unless asked', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', cookie)
      .send({
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: 'fake-embedding',
        baseUrl: `${llm.url}/v1`,
      })
      .expect(201);

    expect(response.body.result.alwaysApply).toBe(false);
  });

  it('(success) attaches every Always Apply config to a new integration, and queues a reindex', async () => {
    const first = await createConfig({ alwaysApply: true });
    const second = await createConfig({ alwaysApply: true });
    await createConfig({ alwaysApply: false });

    const userIntegrationId = await createIntegration();

    expect(await attachedConfigIds(userIntegrationId)).toEqual(
      [first, second].sort(),
    );
    expect(enqueueReindex).toHaveBeenCalledWith(userIntegrationId);
  });

  it('(success) deleting the integration deletes its embedding config links too', async () => {
    const configId = await createConfig({ alwaysApply: true });
    const userIntegrationId = await createIntegration();
    expect(await attachedConfigIds(userIntegrationId)).toEqual([configId]);

    await request(app.getHttpServer())
      .delete(`/v1/user-integration/${userIntegrationId}`)
      .set('Cookie', cookie)
      .expect(204);

    expect(await attachedConfigIds(userIntegrationId)).toEqual([]);
    const [{ count }] = await options.dataSource.query(
      'SELECT count(*)::int AS count FROM user_integration_embedding_config WHERE user_integration_id = $1 AND deleted_at IS NOT NULL',
      [userIntegrationId],
    );
    expect(count).toBe(1);
  });

  it('(success) attaches nothing when no config is Always Apply', async () => {
    await createConfig();

    const userIntegrationId = await createIntegration();

    expect(await attachedConfigIds(userIntegrationId)).toEqual([]);
    expect(enqueueReindex).not.toHaveBeenCalled();
  });

  it('(success) attaches an Always Apply config another member of the organization made', async () => {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const configId = await createConfig({ alwaysApply: true }, other.cookie);

    const userIntegrationId = await createIntegration();

    expect(await attachedConfigIds(userIntegrationId)).toEqual([configId]);
  });

  it('(success) turning Always Apply on later does not touch existing integrations', async () => {
    const configId = await createConfig();
    const existingIntegrationId = await createIntegration();

    const response = await request(app.getHttpServer())
      .patch(`/v1/embedding-config/${configId}`)
      .set('Cookie', cookie)
      .send({ alwaysApply: true })
      .expect(200);
    expect(response.body.result.alwaysApply).toBe(true);

    expect(await attachedConfigIds(existingIntegrationId)).toEqual([]);

    const newIntegrationId = await createIntegration();
    expect(await attachedConfigIds(newIntegrationId)).toEqual([configId]);
  });

  it('(success) turning Always Apply off keeps existing attachments and stops new ones', async () => {
    const configId = await createConfig({ alwaysApply: true });
    const existingIntegrationId = await createIntegration();

    await request(app.getHttpServer())
      .patch(`/v1/embedding-config/${configId}`)
      .set('Cookie', cookie)
      .send({ alwaysApply: false })
      .expect(200);

    expect(await attachedConfigIds(existingIntegrationId)).toEqual([configId]);

    const newIntegrationId = await createIntegration();
    expect(await attachedConfigIds(newIntegrationId)).toEqual([]);
  });

  it('(success) still creates the integration when queuing the reindex fails', async () => {
    const configId = await createConfig({ alwaysApply: true });
    enqueueReindex.mockRejectedValueOnce(new Error('enqueue blew up'));

    const userIntegrationId = await createIntegration();

    expect(await attachedConfigIds(userIntegrationId)).toEqual([configId]);
  });

  it('(error) 400 for a non-boolean alwaysApply', async () => {
    await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', cookie)
      .send({
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: 'fake-embedding',
        baseUrl: `${llm.url}/v1`,
        alwaysApply: 'yes',
      })
      .expect(400);
  });
});
