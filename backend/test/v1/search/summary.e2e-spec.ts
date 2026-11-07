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

// GET /v1/search/summary runs the real Postgres search, then summarizes
// with a rag_config pointed at a local fake Anthropic API (see
// test/util/fake-llm-server.ts), which always answers "OK".
describe('SearchController summary (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let cookie: string;
  let user: any;
  let llm: FakeLlmServer;

  // A valid v4 id (ragConfigId is validated as one) that matches no row
  const NON_EXISTENT_ID = randomUUID();
  const searchableText =
    'Project kickoff notes. The team agreed to ship the hello world demo ' +
    'before the planning meeting on Friday.';

  async function createRagConfigId(as = cookie): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/rag-config')
      .set('Cookie', as)
      .send({
        provider: 'anthropic',
        credentials: { apiKey: FAKE_LLM_API_KEY },
        config: { model: FAKE_LLM_MODEL, baseUrl: llm.url },
        name: 'Fake Claude',
        prompt: 'Speak like a pirate.',
      })
      .expect(201);
    return response.body.result.id;
  }

  async function createContent(
    text = searchableText,
    externalId = 'hello-1',
    externalTimestamp = new Date('2026-01-02T03:04:05.000Z'),
  ) {
    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationId: 'hello-world',
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );
    await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: { message: 'Hello world' },
        searchableText: text,
        externalId,
        externalTimestamp,
      }),
    );
  }

  function summarize(query: Record<string, any>, as: string | null = cookie) {
    const req = request(app.getHttpServer())
      .get('/v1/search/summary')
      .query(query);
    return as ? req.set('Cookie', as) : req;
  }

  beforeAll(async () => {
    llm = await startFakeLlmServer();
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
    user = values.user;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  it('(success) summarizes the search results with the RAG config', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const before = llm.requests.length;

    const response = await summarize({ q: 'kickoff', ragConfigId }).expect(200);

    expect(response.body.operation).toBe('search.summary');
    expect(response.body.requestId).toBeDefined();
    expect(response.body.result).toMatchObject({
      summary: 'OK',
      status: 'processed from 1 result',
      ragConfig: {
        id: ragConfigId,
        name: 'Fake Claude',
        provider: 'anthropic',
        config: { model: FAKE_LLM_MODEL, baseUrl: llm.url },
      },
    });
    expect(response.body.result.ragConfig.credentials).toBeUndefined();
    expect(response.body.result.results).toBeUndefined();

    // One summarizing call, carrying the personality and the result text
    expect(llm.requests.slice(before)).toEqual(['/v1/messages']);
    const body = llm.bodies[llm.bodies.length - 1];
    expect(JSON.stringify(body.system)).toContain('Speak like a pirate.');
    expect(JSON.stringify(body.messages)).toContain('Question: kickoff');
    expect(JSON.stringify(body.messages)).toContain(searchableText);
  });

  it('(success) forwards sortKey/sortValue to the underlying search', async () => {
    await createContent(
      'Kickoff notes from the early planning session.',
      'kickoff-early',
      new Date('2026-01-01T00:00:00.000Z'),
    );
    await createContent(
      'Kickoff notes from the later follow-up session.',
      'kickoff-late',
      new Date('2026-06-01T00:00:00.000Z'),
    );
    const ragConfigId = await createRagConfigId();
    const before = llm.requests.length;

    await summarize({
      q: 'kickoff',
      ragConfigId,
      sortKey: 'externalTimestamp',
      sortValue: 'asc',
    }).expect(200);

    const body = llm.bodies[llm.bodies.length - 1];
    const prompt = JSON.stringify(body.messages);
    // Ascending externalTimestamp - the earlier result must be numbered
    // first ([1]) rather than the default (most-recent-first) order.
    expect(prompt.indexOf('early planning')).toBeLessThan(
      prompt.indexOf('later follow-up'),
    );
    expect(llm.requests.slice(before)).toEqual(['/v1/messages']);
  });

  it('(success) does not record the query in search analytics', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();

    await summarize({ q: 'kickoff', ragConfigId }).expect(200);

    const rows = await options.dataSource.query('SELECT id FROM search_query');
    expect(rows).toHaveLength(0);
  });

  it('(success) skips the model call when the search finds nothing', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const before = llm.requests.length;

    const response = await summarize({
      q: 'nonexistentterm',
      ragConfigId,
    }).expect(200);

    expect(response.body.result).toMatchObject({
      summary: '',
      status: 'skipped from 0 results',
    });
    expect(llm.requests.length).toBe(before);
  });

  it('(success) returns 200 with a failed status when the provider errors', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    // Simulate a key revoked after the config was saved
    await options.dataSource.query(
      `UPDATE rag_config SET credentials = '{"apiKey":"sk-revoked"}' WHERE id = $1`,
      [ragConfigId],
    );

    const response = await summarize({ q: 'kickoff', ragConfigId }).expect(200);

    expect(response.body.result).toMatchObject({
      summary: '',
      status: 'failed from 1 result',
      ragConfig: { id: ragConfigId },
    });
    expect(response.body.result.ragConfig.credentials).toBeUndefined();
  });

  it('(error) 404 for a non-existent RAG config', async () => {
    await summarize({ q: 'kickoff', ragConfigId: NON_EXISTENT_ID }).expect(404);
  });

  it("(error) 404 for another user's RAG config, without calling the model", async () => {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const otherRagConfigId = await createRagConfigId(other.cookie);
    await createContent();
    const before = llm.requests.length;

    await summarize({ q: 'kickoff', ragConfigId: otherRagConfigId }).expect(
      404,
    );
    expect(llm.requests.length).toBe(before);
  });

  it('(error) 400 when ragConfigId is missing', async () => {
    await summarize({ q: 'kickoff' }).expect(400);
  });

  it('(error) 400 when q is missing', async () => {
    const ragConfigId = await createRagConfigId();
    await summarize({ ragConfigId }).expect(400);
  });

  it('(error) 403 if not authenticated', async () => {
    await summarize(
      { q: 'kickoff', ragConfigId: NON_EXISTENT_ID },
      null,
    ).expect(403);
  });
});
