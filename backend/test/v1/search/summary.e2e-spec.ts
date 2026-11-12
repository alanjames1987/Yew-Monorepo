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
import {
  indexContentForSearch,
  clearSearchIndices,
} from '../../util/index-content-for-search';

// GET /v1/search/summary runs the real OpenSearch search, then summarizes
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
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );
    const saved = await options.REPOSITORIES.userIntegrationContent.save(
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
    await indexContentForSearch(app, saved);
  }

  function summarize(query: Record<string, any>, as: string | null = cookie) {
    const req = request(app.getHttpServer())
      .get('/v1/search/summary')
      .query(query);
    return as ? req.set('Cookie', as) : req;
  }

  // GET /v1/search/summary now streams SSE events ('chunk'/'done'/'error')
  // instead of one JSON body - see Trello card UI3QRycB. This reassembles
  // the pieces a real client would: joined chunk text as the summary,
  // plus whatever the terminal event ('done' or 'error') carried.
  function parseSseEvents(text: string): any[] {
    return text
      .split('\n\n')
      .map((block) =>
        block.split('\n').find((line) => line.startsWith('data: ')),
      )
      .filter((line): line is string => !!line)
      .map((line) => JSON.parse(line.slice('data: '.length)));
  }

  function collectSummary(text: string): {
    summary: string;
    terminal: any;
  } {
    const events = parseSseEvents(text);
    const summary = events
      .filter((e) => e.type === 'chunk')
      .map((e) => e.text)
      .join('');
    const terminal = events[events.length - 1];
    return { summary, terminal };
  }

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await clearSearchIndices(app);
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
    // OpenSearch content too - App.clearDatabase() only truncates
    // Postgres, and createContent() above now indexes fixture content
    // via indexContentForSearch().
    await App.clearDatabase();
    await clearSearchIndices(app);
  });

  it('(success) summarizes the search results with the RAG config', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const before = llm.requests.length;

    const response = await summarize({ q: 'kickoff', ragConfigId }).expect(200);
    const { summary, terminal } = collectSummary(response.text);

    expect(summary).toBe('OK');
    expect(terminal).toMatchObject({
      type: 'done',
      status: 'processed from 1 result',
      ragConfig: {
        id: ragConfigId,
        name: 'Fake Claude',
        provider: 'anthropic',
        config: { model: FAKE_LLM_MODEL, baseUrl: llm.url },
      },
    });
    expect(terminal.ragConfig.credentials).toBeUndefined();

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
    const { summary, terminal } = collectSummary(response.text);

    expect(summary).toBe('');
    expect(terminal).toMatchObject({
      type: 'done',
      status: 'skipped from 0 results',
    });
    expect(llm.requests.length).toBe(before);
  });

  it('(success) returns a failed status when the provider errors', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    // Simulate a key revoked after the config was saved
    await options.dataSource.query(
      `UPDATE rag_config SET credentials = '{"apiKey":"sk-revoked"}' WHERE id = $1`,
      [ragConfigId],
    );

    const response = await summarize({ q: 'kickoff', ragConfigId }).expect(200);
    const { summary, terminal } = collectSummary(response.text);

    expect(summary).toBe('');
    expect(terminal).toMatchObject({
      type: 'done',
      status: 'failed from 1 result',
      ragConfig: { id: ragConfigId },
    });
    expect(terminal.ragConfig.credentials).toBeUndefined();
  });

  // A real 404 isn't possible once the SSE stream has started (the 200
  // + headers are already committed) - this gets a 200 with a typed
  // 'error' event instead. See the controller's comment on this trade-off.
  it('(error) error event for a non-existent RAG config', async () => {
    const response = await summarize({
      q: 'kickoff',
      ragConfigId: NON_EXISTENT_ID,
    }).expect(200);
    const events = parseSseEvents(response.text);

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('error');
  });

  it("(error) error event for another user's RAG config, without calling the model", async () => {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const otherRagConfigId = await createRagConfigId(other.cookie);
    await createContent();
    const before = llm.requests.length;

    const response = await summarize({
      q: 'kickoff',
      ragConfigId: otherRagConfigId,
    }).expect(200);
    const events = parseSseEvents(response.text);

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('error');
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
