import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

// No provider is ever called - saving a config only constructs the
// LangChain adapter (see src/common/llm/build-chat-model.ts), so fake
// API keys are enough.
describe('AgentConfigController (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let cookie: string;

  const validBody = {
    provider: 'anthropic',
    credentials: { apiKey: 'sk-ant-fake' },
    config: { model: 'claude-sonnet-5-5' },
    name: 'Sonnet agent',
    prompt: 'Work carefully and explain each step.',
  };

  const NON_EXISTENT_ID = '00000000-0000-0000-0000-000000000000';

  function createConfig(body: any = validBody, as = cookie) {
    return request(app.getHttpServer())
      .post('/v1/agent-config')
      .set('Cookie', as)
      .send(body);
  }

  // A second user with their own config, for ownership checks
  async function createOtherUsersConfigId(): Promise<string> {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const response = await createConfig(validBody, other.cookie).expect(201);
    return response.body.result.id;
  }

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = values.cookie;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('POST /v1/agent-config', () => {
    it('(success) creates a config and never returns credentials', async () => {
      const response = await createConfig().expect(201);

      expect(response.body.operation).toBe('agentConfig.createOne');
      expect(response.body.result).toMatchObject({
        provider: 'anthropic',
        name: 'Sonnet agent',
        config: { model: 'claude-sonnet-5-5' },
        prompt: 'Work carefully and explain each step.',
      });
      expect(response.body.result.id).toBeDefined();
      expect(response.body.result.credentials).toBeUndefined();
    });

    it('(success) defaults maxSteps to 10', async () => {
      const response = await createConfig().expect(201);

      expect(response.body.result.maxSteps).toBe(10);
    });

    it('(success) stores a custom maxSteps', async () => {
      const response = await createConfig({
        ...validBody,
        maxSteps: 25,
      }).expect(201);

      expect(response.body.result.maxSteps).toBe(25);
    });

    it('(error) 400 when maxSteps is below 1', async () => {
      await createConfig({ ...validBody, maxSteps: 0 }).expect(400);
    });

    it('(error) 400 when maxSteps is above 100', async () => {
      await createConfig({ ...validBody, maxSteps: 101 }).expect(400);
    });

    it('(error) 400 when maxSteps is not an integer', async () => {
      await createConfig({ ...validBody, maxSteps: 2.5 }).expect(400);
    });

    it('(success) creates a self-hosted config with a baseUrl and no credentials', async () => {
      const response = await createConfig({
        provider: 'ollama',
        config: { model: 'qwen3:8b', baseUrl: 'http://ollama.local:11434' },
      }).expect(201);

      expect(response.body.result.config.baseUrl).toBe(
        'http://ollama.local:11434',
      );
      expect(response.body.result.name).toBeNull();
      expect(response.body.result.prompt).toBeNull();
    });

    it('(error) 422 for an unsupported provider', async () => {
      await createConfig({ ...validBody, provider: 'not-a-provider' }).expect(
        422,
      );
    });

    it('(error) 422 when config.model is missing', async () => {
      await createConfig({ ...validBody, config: {} }).expect(422);
    });

    it('(error) 422 when a provider that needs an API key gets none', async () => {
      await createConfig({ ...validBody, credentials: {} }).expect(422);
    });

    it('(error) 400 when config is missing', async () => {
      await createConfig({ provider: 'ollama' }).expect(400);
    });

    it('(error) 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .post('/v1/agent-config')
        .send(validBody)
        .expect(403);
    });
  });

  describe('GET /v1/agent-config', () => {
    it("(success) lists only the caller's configs", async () => {
      await createConfig().expect(201);
      await createConfig({ ...validBody, name: 'Second' }).expect(201);
      await createOtherUsersConfigId();

      const response = await request(app.getHttpServer())
        .get('/v1/agent-config')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('agentConfig.readMany');
      expect(response.body.pagination.total).toBe(2);
      expect(response.body.results).toHaveLength(2);
      for (const result of response.body.results) {
        expect(result.credentials).toBeUndefined();
      }
    });
  });

  describe('GET /v1/agent-config/:id', () => {
    it('(success) reads one config', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .get(`/v1/agent-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('agentConfig.readOne');
      expect(response.body.result.id).toBe(created.body.result.id);
      expect(response.body.result.credentials).toBeUndefined();
    });

    it('(error) 404 for a non-existent config', async () => {
      await request(app.getHttpServer())
        .get(`/v1/agent-config/${NON_EXISTENT_ID}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it("(error) 404 for another user's config", async () => {
      const otherId = await createOtherUsersConfigId();

      await request(app.getHttpServer())
        .get(`/v1/agent-config/${otherId}`)
        .set('Cookie', cookie)
        .expect(404);
    });
  });

  describe('PATCH /v1/agent-config/:id', () => {
    it('(success) updates name and prompt', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/agent-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ name: 'Renamed', prompt: 'Be friendly.' })
        .expect(200);

      expect(response.body.operation).toBe('agentConfig.updateOne');
      expect(response.body.result).toMatchObject({
        name: 'Renamed',
        prompt: 'Be friendly.',
        provider: 'anthropic',
        config: { model: 'claude-sonnet-5-5' },
      });
    });

    it('(success) updates maxSteps and leaves other fields alone', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/agent-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ maxSteps: 3 })
        .expect(200);

      expect(response.body.result.maxSteps).toBe(3);
      expect(response.body.result.name).toBe('Sonnet agent');
    });

    it('(error) 400 when updating maxSteps out of range', async () => {
      const created = await createConfig().expect(201);

      await request(app.getHttpServer())
        .patch(`/v1/agent-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ maxSteps: 1000 })
        .expect(400);
    });

    it('(success) clears the prompt with null', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/agent-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ prompt: null })
        .expect(200);

      expect(response.body.result.prompt).toBeNull();
    });

    it('(success) switches provider, model and key together', async () => {
      const created = await createConfig().expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/agent-config/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({
          provider: 'openai',
          credentials: { apiKey: 'sk-fake' },
          config: { model: 'gpt-5' },
        })
        .expect(200);

      expect(response.body.result.provider).toBe('openai');
      expect(response.body.result.config).toEqual({ model: 'gpt-5' });
      expect(response.body.result.credentials).toBeUndefined();
    });

    it('(error) 422 and no change when the update fails validation', async () => {
      const created = await createConfig().expect(201);
      const id = created.body.result.id;

      await request(app.getHttpServer())
        .patch(`/v1/agent-config/${id}`)
        .set('Cookie', cookie)
        .send({ provider: 'not-a-provider' })
        .expect(422);

      const response = await request(app.getHttpServer())
        .get(`/v1/agent-config/${id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.result.provider).toBe('anthropic');
    });

    it("(error) 404 for another user's config", async () => {
      const otherId = await createOtherUsersConfigId();

      await request(app.getHttpServer())
        .patch(`/v1/agent-config/${otherId}`)
        .set('Cookie', cookie)
        .send({ name: 'Hijacked' })
        .expect(404);
    });

    it('(error) 403 if not authenticated', async () => {
      const created = await createConfig().expect(201);

      await request(app.getHttpServer())
        .patch(`/v1/agent-config/${created.body.result.id}`)
        .send({ name: 'Nope' })
        .expect(403);
    });
  });

  describe('DELETE /v1/agent-config/:id', () => {
    it('(success) deletes a config', async () => {
      const created = await createConfig().expect(201);
      const id = created.body.result.id;

      await request(app.getHttpServer())
        .delete(`/v1/agent-config/${id}`)
        .set('Cookie', cookie)
        .expect(204);

      await request(app.getHttpServer())
        .get(`/v1/agent-config/${id}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it("(error) 404 and nothing deleted for another user's config", async () => {
      const otherId = await createOtherUsersConfigId();

      await request(app.getHttpServer())
        .delete(`/v1/agent-config/${otherId}`)
        .set('Cookie', cookie)
        .expect(404);

      const stillThere = await options.dataSource.query(
        'SELECT id FROM agent_config WHERE id = $1',
        [otherId],
      );
      expect(stillThere).toHaveLength(1);
    });
  });
});
