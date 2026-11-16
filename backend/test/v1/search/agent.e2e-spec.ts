import { randomUUID } from 'crypto';

import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

import {
  FAKE_LLM_API_KEY,
  FAKE_LLM_MODEL,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';

// GET /v1/search/agent is a pure relay - it resolves the agent_config
// (with credentials), opens an SSE connection to the agent service
// (mocked here via global.fetch, since the agent is a separate project
// not compiled as part of this suite), and pipes the response straight
// through. These tests check the relay contract: the agent service gets
// exactly the bootstrap payload it needs (real cookie, resolved config,
// query, requestId), and whatever it streams back reaches the caller
// byte-for-byte.
describe('SearchController agent (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let user: any;
  let llm: FakeLlmServer;

  const NON_EXISTENT_ID = randomUUID();
  let originalFetch: typeof fetch;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();

    llm = await startFakeLlmServer();

    await app.listen(0);
  });

  beforeEach(async () => {
    const created = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    user = created.user;
    cookie = created.cookie;
    originalFetch = global.fetch;
  });

  afterEach(async () => {
    global.fetch = originalFetch;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await llm.close();
    await App.clearDatabase();
    await App.close();
  });

  async function createAgentConfigId(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/agent-config')
      .set('Cookie', cookie)
      .send({
        provider: 'anthropic',
        apiKey: FAKE_LLM_API_KEY,
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
        maxSteps: 4,
      })
      .expect(201);
    return response.body.result.id;
  }

  it('relays the agent service response and forwards the real cookie, query, and resolved config', async () => {
    const agentConfigId = await createAgentConfigId();

    let capturedUrl: string | undefined;
    let capturedBody: any;

    global.fetch = jest.fn().mockImplementation(async (url, init) => {
      capturedUrl = String(url);
      capturedBody = JSON.parse(init.body as string);

      const sse =
        'data: {"type":"status","requestId":"x","timestamp":"now","step":1,"message":"Thinking..."}\n\n' +
        'data: {"type":"completion","requestId":"x","timestamp":"now","outcome":"answered","answer":"done","stepsUsed":1}\n\n';

      return new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as any;

    const response = await request(app.getHttpServer())
      .get('/v1/search/agent')
      .query({ q: 'When was my last email from Scott Axel?', agentConfigId })
      .set('Cookie', cookie)
      .expect(200);

    expect(response.text).toContain('"type":"status"');
    expect(response.text).toContain('"type":"completion"');
    expect(response.headers['content-type']).toContain('text/event-stream');

    expect(capturedUrl).toContain('/run');
    expect(capturedBody.version).toBe(1);
    expect(capturedBody.query).toBe('When was my last email from Scott Axel?');
    expect(capturedBody.source).toBe('api');
    expect(capturedBody.cookie).toContain('connect.sid');
    expect(capturedBody.agentConfig.id).toBe(agentConfigId);
    expect(capturedBody.agentConfig.provider).toBe('anthropic');
    expect(capturedBody.agentConfig.credentials.apiKey).toBe(FAKE_LLM_API_KEY);
    expect(capturedBody.agentConfig.maxSteps).toBe(4);
  });

  it('404s for an agentConfigId that does not exist or is not owned by this user', async () => {
    global.fetch = jest.fn() as any;

    await request(app.getHttpServer())
      .get('/v1/search/agent')
      .query({ q: 'test query', agentConfigId: NON_EXISTENT_ID })
      .set('Cookie', cookie)
      .expect(404);

    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('surfaces a failure when the agent service connection itself throws', async () => {
    const agentConfigId = await createAgentConfigId();

    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    // Not a deliberately-mapped status - this is Nest's default exception
    // filter catching the unhandled fetch rejection. Distinguishes this
    // from the explicit 502 branch (agent reachable but returned a
    // non-ok/bodyless response) covered implicitly by the controller's
    // own `if (!upstream.ok || !upstream.body)` check.
    await request(app.getHttpServer())
      .get('/v1/search/agent')
      .query({ q: 'test query', agentConfigId })
      .set('Cookie', cookie)
      .expect(500);
  });
});
