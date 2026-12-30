import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';

import {
  FAKE_LLM_API_KEY,
  FAKE_LLM_MODEL,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';

// Saving a config sends the provider one test request (see
// validateChatModel() in src/common/llm/build-chat-model.ts). Every
// config here points its baseUrl at a local fake provider, so the real
// LangChain adapters run without calling a real API.
describe('RagConfigController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let llm: FakeLlmServer;
  let validBody: any;
  let organizationId: string;

  const NON_EXISTENT_ID = '00000000-0000-0000-0000-000000000000';

  // In the default organization, unless the body names another: the
  // request's organization goes in the address, never the body (Trello
  // ejNdM3Ei)
  function createConfig(body: any = validBody, as = cookie) {
    const { organizationId: inOrganization = organizationId, ...rest } = body;
    return request(app.getHttpServer())
      .post(`/v1/rag-config?organizationId=${inOrganization}`)
      .set('Cookie', as)
      .send(rest);
  }

  // A config made by another member of the organization. Configs belong
  // to the organization, so every member shares it (Trello yZHpHevi).
  async function createOtherUsersConfigId(): Promise<string> {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const response = await createConfig(validBody, other.cookie).expect(201);
    expect(response.body.result.createdByUserId).toBe(other.user.id);
    return response.body.result.id;
  }

  // Someone outside the organization: removed from the default one
  async function createOutsiderCookie(): Promise<string> {
    const outsider = await createUserAndSessionCookie({
      options,
      user: { ...userMock.user2, email: 'outsider@test.com' },
    });
    await options.dataSource.query(
      'DELETE FROM organization_user WHERE user_id = $1',
      [outsider.user.id],
    );
    return outsider.cookie;
  }

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    validBody = {
      provider: 'anthropic',
      apiKey: FAKE_LLM_API_KEY,
      model: FAKE_LLM_MODEL,
      baseUrl: llm.url,
      name: 'Sonnet answers',
      prompt: 'Answer briefly and cite your sources.',
    };
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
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
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('POST /v1/rag-config', () => {
    it('(success) creates a config and never returns the apiKey', async () => {
      const response = await createConfig().expect(201);

      expect(response.body.operation).toBe('ragConfig.createOne');
      expect(response.body.result).toMatchObject({
        provider: 'anthropic',
        name: 'Sonnet answers',
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
        prompt: 'Answer briefly and cite your sources.',
      });
      expect(response.body.result.id).toBeDefined();
      expect(response.body.result.apiKey).toBeUndefined();
    });

    it('(success) sends the provider a test request before saving', async () => {
      const before = llm.requests.length;

      await createConfig().expect(201);

      expect(llm.requests.slice(before)).toEqual(['/v1/messages']);
    });

    it('(success) creates an OpenAI config', async () => {
      const response = await createConfig({
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: FAKE_LLM_MODEL,
        baseUrl: `${llm.url}/v1`,
      }).expect(201);

      expect(response.body.result.provider).toBe('openai');
    });

    it('(success) creates a self-hosted config with a baseUrl and no apiKey', async () => {
      const response = await createConfig({
        provider: 'ollama',
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
      }).expect(201);

      expect(response.body.result.baseUrl).toBe(llm.url);
      expect(response.body.result.name).toBeNull();
      expect(response.body.result.prompt).toBeNull();
    });

    it('(error) 400 for an unsupported provider, without calling anything', async () => {
      const before = llm.requests.length;

      await createConfig({ ...validBody, provider: 'not-a-provider' }).expect(
        400,
      );

      expect(llm.requests.length).toBe(before);
    });

    it('(error) 422 and nothing saved for a wrong API key', async () => {
      await createConfig({
        ...validBody,
        apiKey: 'sk-wrong',
      }).expect(422);

      const rows = await options.dataSource.query('SELECT id FROM rag_config');
      expect(rows).toHaveLength(0);
    });

    it('(error) 422 for a model the provider does not have', async () => {
      await createConfig({
        ...validBody,
        model: 'no-such-model',
      }).expect(422);
    });

    it('(error) 422 for an unreachable base URL', async () => {
      await createConfig({
        ...validBody,
        baseUrl: 'http://127.0.0.1:1',
      }).expect(422);
    });

    it('(error) 400 when model is missing', async () => {
      await createConfig({
        provider: 'anthropic',
        apiKey: FAKE_LLM_API_KEY,
        baseUrl: llm.url,
      }).expect(400);
    });

    it('(error) 422 when a provider that needs an API key gets none', async () => {
      await createConfig({ ...validBody, apiKey: undefined }).expect(422);
    });

    it('(error) 400 when model is missing for a self-hosted provider', async () => {
      await createConfig({ provider: 'ollama' }).expect(400);
    });

    it('(error) 400 when organizationId is in the body', async () => {
      await request(app.getHttpServer())
        .post('/v1/rag-config')
        .set('Cookie', cookie)
        .send({ ...validBody, organizationId })
        .expect(400);
    });

    it('(error) 400 when organizationId is not a UUID', async () => {
      await createConfig({ ...validBody, organizationId: 'acme' }).expect(400);
    });

    it('(error) 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .post('/v1/rag-config')
        .send(validBody)
        .expect(403);
    });
  });

  describe('GET /v1/rag-config', () => {
    it("(success) lists every config in the caller's organization", async () => {
      await createConfig().expect(201);
      await createConfig({ ...validBody, name: 'Second' }).expect(201);
      await createOtherUsersConfigId();

      const response = await request(app.getHttpServer())
        .get('/v1/rag-config')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('ragConfig.readMany');
      expect(response.body.pagination.total).toBe(3);
      expect(response.body.results).toHaveLength(3);
      for (const result of response.body.results) {
        expect(result.apiKey).toBeUndefined();
      }
    });
  });

  describe('GET /v1/rag-config/:id', () => {
    it('(success) reads one config', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .get(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('ragConfig.readOne');
      expect(response.body.result.id).toBe(created.body.result.id);
      expect(response.body.result.apiKey).toBeUndefined();
    });

    it('(error) 404 for a non-existent config', async () => {
      await request(app.getHttpServer())
        .get(`/v1/rag-config/${NON_EXISTENT_ID}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(success) reads a config another member made', async () => {
      const otherId = await createOtherUsersConfigId();

      await request(app.getHttpServer())
        .get(`/v1/rag-config/${otherId}`)
        .set('Cookie', cookie)
        .expect(200);
    });

    it('(error) 403 for someone outside the organization', async () => {
      const created = await createConfig().expect(201);
      const outsiderCookie = await createOutsiderCookie();

      await request(app.getHttpServer())
        .get(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', outsiderCookie)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/rag-config')
        .set('Cookie', outsiderCookie)
        .expect(403);
    });
  });

  describe('PATCH /v1/rag-config/:id', () => {
    it('(success) updates name and prompt', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ name: 'Renamed', prompt: 'Be friendly.' })
        .expect(200);

      expect(response.body.operation).toBe('ragConfig.updateOne');
      expect(response.body.result).toMatchObject({
        name: 'Renamed',
        prompt: 'Be friendly.',
        provider: 'anthropic',
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
      });
    });

    it('(success) a name-only update makes no provider request', async () => {
      const created = await createConfig().expect(201);
      const before = llm.requests.length;

      await request(app.getHttpServer())
        .patch(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ name: 'Just a rename' })
        .expect(200);

      expect(llm.requests.length).toBe(before);
    });

    it('(success) clears the prompt with null', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ prompt: null })
        .expect(200);

      expect(response.body.result.prompt).toBeNull();
    });

    it('(success) switches provider, model and key together', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({
          provider: 'openai',
          apiKey: FAKE_LLM_API_KEY,
          model: FAKE_LLM_MODEL,
          baseUrl: `${llm.url}/v1`,
        })
        .expect(200);

      expect(response.body.result.provider).toBe('openai');
      expect(response.body.result.model).toBe(FAKE_LLM_MODEL);
      expect(response.body.result.baseUrl).toBe(`${llm.url}/v1`);
      expect(response.body.result.apiKey).toBeUndefined();
    });

    it('(error) 422 and no change when the update fails validation', async () => {
      const created = await createConfig().expect(201);
      const id = created.body.result.id;

      await request(app.getHttpServer())
        .patch(`/v1/rag-config/${id}`)
        .set('Cookie', cookie)
        .send({ apiKey: 'sk-wrong' })
        .expect(422);

      const response = await request(app.getHttpServer())
        .get(`/v1/rag-config/${id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.result.provider).toBe('anthropic');
    });

    it('(error) 400 when switching to an unsupported provider', async () => {
      const created = await createConfig().expect(201);

      await request(app.getHttpServer())
        .patch(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ provider: 'not-a-provider' })
        .expect(400);
    });

    it('(success) updates a config another member made', async () => {
      const otherId = await createOtherUsersConfigId();

      const response = await request(app.getHttpServer())
        .patch(`/v1/rag-config/${otherId}`)
        .set('Cookie', cookie)
        .send({ name: 'Renamed' })
        .expect(200);
      expect(response.body.result.name).toBe('Renamed');
    });

    it('(error) 403 if not authenticated', async () => {
      const created = await createConfig().expect(201);

      await request(app.getHttpServer())
        .patch(`/v1/rag-config/${created.body.result.id}`)
        .send({ name: 'Nope' })
        .expect(403);
    });
  });

  describe('DELETE /v1/rag-config/:id', () => {
    it('(success) deletes a config', async () => {
      const created = await createConfig().expect(201);
      const id = created.body.result.id;

      await request(app.getHttpServer())
        .delete(`/v1/rag-config/${id}`)
        .set('Cookie', cookie)
        .expect(204);

      await request(app.getHttpServer())
        .get(`/v1/rag-config/${id}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(success) deletes a config another member made', async () => {
      const otherId = await createOtherUsersConfigId();

      await request(app.getHttpServer())
        .delete(`/v1/rag-config/${otherId}`)
        .set('Cookie', cookie)
        .expect(204);

      const stillThere = await options.dataSource.query(
        'SELECT id FROM rag_config WHERE id = $1',
        [otherId],
      );
      expect(stillThere).toHaveLength(0);
    });

    it('(error) 403 and nothing deleted for someone outside the organization', async () => {
      const created = await createConfig().expect(201);
      const outsiderCookie = await createOutsiderCookie();

      await request(app.getHttpServer())
        .delete(`/v1/rag-config/${created.body.result.id}`)
        .set('Cookie', outsiderCookie)
        .expect(403);

      const stillThere = await options.dataSource.query(
        'SELECT id FROM rag_config WHERE id = $1',
        [created.body.result.id],
      );
      expect(stillThere).toHaveLength(1);
    });
  });
});
