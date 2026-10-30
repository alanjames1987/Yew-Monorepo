import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

import {
  FAKE_LLM_API_KEY,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';

import { EmbeddingElasticsearchService } from '../../../src/v1/embedding-config/embedding-elasticsearch.service';
import { EmbeddingIndexerService } from '../../../src/v1/user-integration-embedding-config/embedding-indexer.service';

// Creating an embedding config calls embedQuery("ok") and provisions an
// index (fake OpenAI provider, see test/util/fake-llm-server.ts) - same
// setup as embedding-config.e2e-spec.ts. No real Elasticsearch in this
// environment, so index calls are stubbed and asserted on instead.
describe('UserIntegrationEmbeddingConfigController (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let cookie: string;
  let llm: FakeLlmServer;
  let embeddingConfigId: string;
  let userIntegrationId: string;
  let reindexIntegration: jest.SpyInstance;

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    options = await App.init();
    app = options.app;

    const esService = app.get(EmbeddingElasticsearchService);
    jest.spyOn(esService, 'provisionIndex').mockResolvedValue(undefined);
    jest.spyOn(esService, 'deleteIndex').mockResolvedValue(undefined);

    const indexerService = app.get(EmbeddingIndexerService);
    reindexIntegration = jest.spyOn(indexerService, 'reindexIntegration');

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
    reindexIntegration.mockClear();

    const configResponse = await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', cookie)
      .send({
        provider: 'openai',
        credentials: { apiKey: FAKE_LLM_API_KEY },
        config: { model: 'fake-embedding', baseUrl: `${llm.url}/v1` },
        name: 'Fake embeddings',
      })
      .expect(201);
    embeddingConfigId = configResponse.body.result.id;

    const integrationResponse = await request(app.getHttpServer())
      .post('/v1/user-integration')
      .set('Cookie', cookie)
      .send({
        integrationId: 'hello-world',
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
    it('(success) attaches the config and triggers a reindex of the integration', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user-integration-embedding-config')
        .set('Cookie', cookie)
        .send({ userIntegrationId, embeddingConfigId })
        .expect(201);

      expect(response.body.result.userIntegrationId).toBe(userIntegrationId);
      expect(reindexIntegration).toHaveBeenCalledWith(userIntegrationId);
    });

    it('(success) still returns the attachment when the reindex fails', async () => {
      reindexIntegration.mockRejectedValueOnce(new Error('reindex blew up'));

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
});
