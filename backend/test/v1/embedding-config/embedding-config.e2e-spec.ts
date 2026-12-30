import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';

import {
  FAKE_LLM_API_KEY,
  FAKE_LLM_EMBEDDING_DIMENSION,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';

import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';

// Creating an embedding config calls embedQuery("ok") and provisions an
// OpenSearch index. The provider is a local fake OpenAI API (see
// test/util/fake-llm-server.ts). The e2e environment has no OpenSearch
// (.env.test doesn't set OPENSEARCH_HOST), so the two index calls are
// stubbed and asserted on instead.
describe('EmbeddingConfigController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let llm: FakeLlmServer;
  let provisionIndex: jest.SpyInstance;
  let deleteIndex: jest.SpyInstance;
  let validBody: any;
  let organizationId: string;

  const NON_EXISTENT_ID = '00000000-0000-0000-0000-000000000000';

  // In the default organization, unless the body names another: the
  // request's organization goes in the address, never the body (Trello
  // ejNdM3Ei)
  function createConfig(body: any = validBody, as = cookie) {
    const { organizationId: inOrganization = organizationId, ...rest } = body;
    return request(app.getHttpServer())
      .post(`/v1/embedding-config?organizationId=${inOrganization}`)
      .set('Cookie', as)
      .send(rest);
  }

  async function createConfigId(as = cookie): Promise<string> {
    const response = await createConfig(validBody, as).expect(201);
    return response.body.result.id;
  }

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    validBody = {
      provider: 'openai',
      model: 'fake-embedding',
      baseUrl: `${llm.url}/v1`,
      apiKey: FAKE_LLM_API_KEY,
      name: 'Fake embeddings',
    };
    options = await App.init();
    app = options.app;

    const openSearchService = app.get(EmbeddingOpenSearchService);
    provisionIndex = jest
      .spyOn(openSearchService, 'provisionIndex')
      .mockResolvedValue(undefined);
    deleteIndex = jest
      .spyOn(openSearchService, 'deleteIndex')
      .mockResolvedValue(undefined);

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
    organizationId = await defaultOrganizationId(options.dataSource);
    provisionIndex.mockClear();
    deleteIndex.mockClear();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('POST /v1/embedding-config', () => {
    it('(success) validates against the provider and provisions an index', async () => {
      const before = llm.requests.length;

      const response = await createConfig().expect(201);

      expect(llm.requests.slice(before)).toEqual(['/v1/embeddings']);
      expect(response.body.result.dimension).toBe(FAKE_LLM_EMBEDDING_DIMENSION);
      expect(response.body.result.model).toBe('fake-embedding');
      expect(response.body.result.apiKey).toBeUndefined();
      expect(provisionIndex).toHaveBeenCalledWith(
        response.body.result.id,
        FAKE_LLM_EMBEDDING_DIMENSION,
        'cosine',
      );
    });

    it('(error) 400 for an unsupported provider, without calling anything', async () => {
      const before = llm.requests.length;

      await createConfig({ ...validBody, provider: 'anthropic' }).expect(400);

      expect(llm.requests.length).toBe(before);
      expect(provisionIndex).not.toHaveBeenCalled();
    });

    it('(error) 422 and nothing saved for a wrong API key', async () => {
      await createConfig({
        ...validBody,
        apiKey: 'sk-wrong',
      }).expect(422);

      const rows = await options.dataSource.query(
        'SELECT id FROM embedding_config',
      );
      expect(rows).toHaveLength(0);
      expect(provisionIndex).not.toHaveBeenCalled();
    });

    it('(error) 400 when organizationId is in the body, without calling anything', async () => {
      const before = llm.requests.length;

      await request(app.getHttpServer())
        .post('/v1/embedding-config')
        .set('Cookie', cookie)
        .send({ ...validBody, organizationId })
        .expect(400);

      expect(llm.requests.length).toBe(before);
      expect(provisionIndex).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /v1/embedding-config/:id', () => {
    it('(success) deletes the config and drops its index', async () => {
      const id = await createConfigId();

      await request(app.getHttpServer())
        .delete(`/v1/embedding-config/${id}`)
        .set('Cookie', cookie)
        .expect(204);

      await request(app.getHttpServer())
        .get(`/v1/embedding-config/${id}`)
        .set('Cookie', cookie)
        .expect(404);

      expect(deleteIndex).toHaveBeenCalledWith(id);
    });

    it('(success) removes its integration attachments, including detached ones', async () => {
      const id = await createConfigId();

      // Two integrations: one stays attached, one is attached then
      // detached (a soft-deleted row the foreign key still sees)
      const attachmentIds: string[] = [];
      for (const domain of ['gmail', 'hello-world']) {
        const integration = await request(app.getHttpServer())
          .post('/v1/user-integration')
          .set('Cookie', cookie)
          .send({
            integrationDomain: domain,
            credentials: { token: 'fake-token' },
          })
          .expect(201);

        const attachment = await request(app.getHttpServer())
          .post('/v1/user-integration-embedding-config')
          .set('Cookie', cookie)
          .send({
            userIntegrationId: integration.body.result.id,
            embeddingConfigId: id,
          })
          .expect(201);
        attachmentIds.push(attachment.body.result.id);
      }

      await request(app.getHttpServer())
        .delete(`/v1/user-integration-embedding-config/${attachmentIds[1]}`)
        .set('Cookie', cookie)
        .expect(204);

      await request(app.getHttpServer())
        .delete(`/v1/embedding-config/${id}`)
        .set('Cookie', cookie)
        .expect(204);

      const rows = await options.dataSource.query(
        'SELECT id FROM user_integration_embedding_config WHERE embedding_config_id = $1',
        [id],
      );
      expect(rows).toHaveLength(0);
    });

    it('(success) still deletes the config when dropping the index fails', async () => {
      const id = await createConfigId();
      deleteIndex.mockRejectedValueOnce(new Error('index delete failed'));

      await request(app.getHttpServer())
        .delete(`/v1/embedding-config/${id}`)
        .set('Cookie', cookie)
        .expect(204);

      const rows = await options.dataSource.query(
        'SELECT id FROM embedding_config WHERE id = $1',
        [id],
      );
      expect(rows).toHaveLength(0);
    });

    it('(error) 404 for a non-existent config', async () => {
      await request(app.getHttpServer())
        .delete(`/v1/embedding-config/${NON_EXISTENT_ID}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(success) deletes a config another member of the organization made', async () => {
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      const otherId = await createConfigId(other.cookie);

      await request(app.getHttpServer())
        .delete(`/v1/embedding-config/${otherId}`)
        .set('Cookie', cookie)
        .expect(204);

      const rows = await options.dataSource.query(
        'SELECT id FROM embedding_config WHERE id = $1',
        [otherId],
      );
      expect(rows).toHaveLength(0);
      expect(deleteIndex).toHaveBeenCalledWith(otherId);
    });

    it('(error) 403 and nothing deleted for someone outside the organization', async () => {
      const id = await createConfigId();
      const outsider = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await options.dataSource.query(
        'DELETE FROM organization_user WHERE user_id = $1',
        [outsider.user.id],
      );

      await request(app.getHttpServer())
        .delete(`/v1/embedding-config/${id}`)
        .set('Cookie', outsider.cookie)
        .expect(403);

      const rows = await options.dataSource.query(
        'SELECT id FROM embedding_config WHERE id = $1',
        [id],
      );
      expect(rows).toHaveLength(1);
      expect(deleteIndex).not.toHaveBeenCalled();
    });

    it('(error) 403 if not authenticated', async () => {
      const id = await createConfigId();

      await request(app.getHttpServer())
        .delete(`/v1/embedding-config/${id}`)
        .expect(403);
    });
  });
});
