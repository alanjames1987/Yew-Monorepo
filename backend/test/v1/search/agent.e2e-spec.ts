import { randomUUID } from 'crypto';
import * as http from 'http';
import { AddressInfo } from 'net';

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

// GET /v1/search/agent answers a saved search (qpjOXRxe): q, filters and
// configs come from the search_query row created by POST /v1/search-query.
// The first call runs the agent; later calls replay the stored completion.
//
// It is a pure relay - it resolves the agent_config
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
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'anthropic',
        apiKey: FAKE_LLM_API_KEY,
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
        maxSteps: 4,
      })
      .expect(201);
    return response.body.result.id;
  }

  async function createSearch(body: Record<string, any>, as = cookie) {
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', as)
      .send(body)
      .expect(201);
    return response.body.result.id as string;
  }

  function askAgent(
    searchQueryId: string | undefined,
    as: string | null = cookie,
  ) {
    const req = request(app.getHttpServer())
      .get('/v1/search/agent')
      .query(searchQueryId === undefined ? {} : { searchQueryId });
    return as ? req.set('Cookie', as) : req;
  }

  function parseSseEvents(text: string): any[] {
    return text
      .split('\n\n')
      .map((block) =>
        block.split('\n').find((line) => line.startsWith('data: ')),
      )
      .filter((line): line is string => !!line)
      .map((line) => JSON.parse(line.slice('data: '.length)));
  }

  const COMPLETION = {
    type: 'completion',
    requestId: 'x',
    timestamp: 'now',
    outcome: 'answered',
    answer: 'That is Have You Seen This Snail?',
    stepsUsed: 2,
    sources: [
      {
        id: 'c1',
        integrationDomain: 'jellyfin',
        title: 'S04E13',
        url: null,
        snippet: 'Gary come home',
        score: 0.9,
      },
    ],
  };

  function mockAgentService(captured: { url?: string; body?: any } = {}) {
    global.fetch = jest.fn().mockImplementation(async (url, init) => {
      captured.url = String(url);
      captured.body = JSON.parse(init.body as string);
      const sse =
        'data: {"type":"thought","requestId":"x","timestamp":"now","step":1,"thought":"Thinking..."}\n\n' +
        `data: ${JSON.stringify(COMPLETION)}\n\n`;
      return new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as any;
    return captured;
  }

  it('relays the agent service response and forwards the real cookie, saved query, and resolved config', async () => {
    const agentConfigId = await createAgentConfigId();
    const integrationId = '11111111-1111-4111-8111-111111111111';
    const searchQueryId = await createSearch({
      q: 'When was my last email from Scott Axel?',
      agentConfigId,
      inUserIntegrationIds: [integrationId],
    });
    const captured = mockAgentService();

    const response = await askAgent(searchQueryId).expect(200);

    expect(response.text).toContain('"type":"thought"');
    expect(response.text).toContain('"type":"completion"');
    expect(response.headers['content-type']).toContain('text/event-stream');

    expect(captured.url).toContain('/run');
    expect(captured.body.version).toBe(1);
    expect(captured.body.query).toBe('When was my last email from Scott Axel?');
    expect(captured.body.inUserIntegrationIds).toEqual([integrationId]);
    expect(captured.body.source).toBe('api');
    expect(captured.body.cookie).toContain('connect.sid');
    expect(captured.body.agentConfig.id).toBe(agentConfigId);
    expect(captured.body.agentConfig.provider).toBe('anthropic');
    expect(captured.body.agentConfig.credentials.apiKey).toBe(FAKE_LLM_API_KEY);
    expect(captured.body.agentConfig.maxSteps).toBe(4);
    // The agent's own MCP searches are recorded as children of this search.
    expect(captured.body.parentSearchQueryId).toBe(searchQueryId);

    const rows = await options.dataSource.query(
      'SELECT output, completion FROM agent_output WHERE search_query_id = $1',
      [searchQueryId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].output).toBe(COMPLETION.answer);
    const { requestId, timestamp, ...storedCompletion } = COMPLETION;
    void requestId;
    void timestamp;
    expect(rows[0].completion).toEqual(storedCompletion);
  });

  it('replays the stored answer without calling the agent service again', async () => {
    const agentConfigId = await createAgentConfigId();
    const searchQueryId = await createSearch({ q: 'gary', agentConfigId });
    mockAgentService();
    await askAgent(searchQueryId).expect(200);

    global.fetch = jest.fn() as any;
    const response = await askAgent(searchQueryId).expect(200);
    const events = parseSseEvents(response.text);

    expect(global.fetch).not.toHaveBeenCalled();
    expect(events).toEqual([
      {
        type: 'completion',
        outcome: 'answered',
        answer: COMPLETION.answer,
        stepsUsed: 2,
        sources: COMPLETION.sources,
        stored: true,
      },
    ]);
    const rows = await options.dataSource.query('SELECT id FROM search_query');
    expect(rows).toHaveLength(1);
  });

  // zCJkU7Fy: the browser leaving mid-run must not lose the answer. The
  // mocked agent streams one event, then waits until the client has
  // disconnected before sending its completion.
  it('stores the answer even when the browser disconnects mid-run', async () => {
    const agentConfigId = await createAgentConfigId();
    const searchQueryId = await createSearch({ q: 'gary', agentConfigId });

    let finish!: () => void;
    const clientGone = new Promise<void>((resolve) => (finish = resolve));
    const encoder = new TextEncoder();
    global.fetch = jest.fn().mockImplementation(async () => {
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"type":"thought","requestId":"x","timestamp":"now","step":1,"thought":"Thinking..."}\n\n',
            ),
          );
          await clientGone;
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(COMPLETION)}\n\n`),
          );
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as any;

    const server = app.getHttpServer();
    const { port } = server.address() as AddressInfo;
    // Resolves once the server side has seen the socket close, so the
    // completion is only sent after the backend knows the browser left.
    const serverSawClose = new Promise<void>((resolve) =>
      server.once('connection', (socket: any) =>
        socket.once('close', () => setImmediate(resolve)),
      ),
    );
    await new Promise<void>((resolve, reject) => {
      const clientReq = http.get(
        {
          port,
          path: `/v1/search/agent?searchQueryId=${searchQueryId}`,
          headers: { Cookie: cookie },
        },
        (res) => {
          res.once('data', () => {
            // First event arrived: leave, like a refresh or new search.
            clientReq.destroy();
            resolve();
          });
        },
      );
      clientReq.on('error', (error: any) => {
        if (error.code !== 'ECONNRESET') reject(error);
      });
    });
    await serverSawClose;
    finish();

    let rows: any[] = [];
    for (let attempt = 0; attempt < 50; attempt++) {
      rows = await options.dataSource.query(
        'SELECT output FROM agent_output WHERE search_query_id = $1',
        [searchQueryId],
      );
      if (rows[0]?.output) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(rows[0]?.output).toBe(COMPLETION.answer);

    // Reopening the search replays it, without running the agent again.
    global.fetch = jest.fn() as any;
    const response = await askAgent(searchQueryId).expect(200);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(parseSseEvents(response.text)[0]).toEqual(
      expect.objectContaining({
        type: 'completion',
        answer: COMPLETION.answer,
        stored: true,
      }),
    );
  });

  it('agent_answer_unavailable when a run was started but never finished', async () => {
    const agentConfigId = await createAgentConfigId();
    const searchQueryId = await createSearch({ q: 'gary', agentConfigId });
    await options.dataSource.query(
      `INSERT INTO agent_output (user_id, search_query_id, agent_config_id, output)
       VALUES ($1, $2, $3, NULL)`,
      [user.id, searchQueryId, agentConfigId],
    );
    global.fetch = jest.fn() as any;

    const response = await askAgent(searchQueryId).expect(200);

    expect(parseSseEvents(response.text)).toEqual([
      { type: 'error', message: 'agent_answer_unavailable' },
    ]);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('404s for an agentConfigId that does not exist or is not owned by this user', async () => {
    global.fetch = jest.fn() as any;
    const searchQueryId = await createSearch({
      q: 'test query',
      agentConfigId: NON_EXISTENT_ID,
    });

    await askAgent(searchQueryId).expect(404);

    expect(global.fetch).not.toHaveBeenCalled();
    const rows = await options.dataSource.query('SELECT id FROM agent_output');
    expect(rows).toHaveLength(0);
  });

  it('400s when the search was created without an agentConfigId', async () => {
    global.fetch = jest.fn() as any;
    const searchQueryId = await createSearch({ q: 'test query' });

    const response = await askAgent(searchQueryId).expect(400);

    expect(JSON.stringify(response.body)).toContain(
      'search_has_no_agent_config',
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("404s for another user's search", async () => {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const searchQueryId = await createSearch(
      { q: 'test query', agentConfigId: NON_EXISTENT_ID },
      other.cookie,
    );
    global.fetch = jest.fn() as any;

    await askAgent(searchQueryId).expect(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('400s when searchQueryId is missing or invalid', async () => {
    await askAgent(undefined).expect(400);
    await askAgent('not-a-uuid').expect(400);
  });

  it('403s when not authenticated', async () => {
    await askAgent(NON_EXISTENT_ID, null).expect(403);
  });

  it('surfaces a failure when the agent service connection itself throws', async () => {
    const agentConfigId = await createAgentConfigId();
    const searchQueryId = await createSearch({
      q: 'test query',
      agentConfigId,
    });

    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    // Not a deliberately-mapped status - this is Nest's default exception
    // filter catching the unhandled fetch rejection. Distinguishes this
    // from the explicit 502 branch (agent reachable but returned a
    // non-ok/bodyless response) covered implicitly by the controller's
    // own `if (!upstream.ok || !upstream.body)` check.
    await askAgent(searchQueryId).expect(500);
  });
});
