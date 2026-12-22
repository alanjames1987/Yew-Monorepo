import { randomUUID } from 'crypto';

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
import {
  indexContentForSearch,
  clearSearchIndices,
} from '../../util/index-content-for-search';
import { asMember } from '../../util/as-member';

// GET /v1/search/rag summarizes a saved search (qpjOXRxe): q, filters and
// configs come from the search_query row created by POST /v1/search-query.
// It runs the real OpenSearch search, then summarizes with a rag_config
// pointed at a local fake Anthropic API (see test/util/fake-llm-server.ts),
// which always answers "OK". A search's summary is generated once; later
// calls replay the stored one without calling the model.
describe('SearchController rag (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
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
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'anthropic',
        apiKey: FAKE_LLM_API_KEY,
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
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

  // Saves a search (POST /v1/search-query) and returns its id.
  async function createSearch(
    body: Record<string, any>,
    as = cookie,
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', as)
      .send(body)
      .expect(201);
    return response.body.result.id;
  }

  function summarize(
    searchQueryId: string | undefined,
    as: string | null = cookie,
  ) {
    const req = request(app.getHttpServer())
      .get('/v1/search/rag')
      .query(searchQueryId === undefined ? {} : { searchQueryId });
    return as ? req.set('Cookie', as) : req;
  }

  // GET /v1/search/rag now streams SSE events ('chunk'/'done'/'error')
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

  it('(success) summarizes the saved search with its RAG config and stores it', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const searchQueryId = await createSearch({ q: 'kickoff', ragConfigId });
    const before = llm.requests.length;

    const response = await summarize(searchQueryId).expect(200);
    const { summary, terminal } = collectSummary(response.text);

    expect(summary).toBe('OK');
    expect(terminal).toMatchObject({
      type: 'done',
      status: 'processed from 1 result',
      ragConfig: {
        id: ragConfigId,
        name: 'Fake Claude',
        provider: 'anthropic',
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
      },
    });
    expect(terminal.stored).toBeUndefined();
    expect(terminal.ragConfig.apiKey).toBeUndefined();

    // One summarizing call, carrying the personality and the result text
    expect(llm.requests.slice(before)).toEqual(['/v1/messages']);
    const body = llm.bodies[llm.bodies.length - 1];
    expect(JSON.stringify(body.system)).toContain('Speak like a pirate.');
    expect(JSON.stringify(body.messages)).toContain('Search query: kickoff');
    expect(JSON.stringify(body.messages)).toContain(searchableText);

    const rows = await options.dataSource.query(
      'SELECT output, status, sources, rag_config_id FROM rag_output WHERE search_query_id = $1',
      [searchQueryId],
    );
    expect(rows).toEqual([
      {
        output: 'OK',
        status: 'processed from 1 result',
        sources: [],
        rag_config_id: ragConfigId,
      },
    ]);
  });

  it('(success) replays the stored summary without calling the model again', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const searchQueryId = await createSearch({ q: 'kickoff', ragConfigId });
    const first = collectSummary(
      (await summarize(searchQueryId).expect(200)).text,
    );
    const before = llm.requests.length;

    const response = await summarize(searchQueryId).expect(200);
    const events = parseSseEvents(response.text);
    const replay = collectSummary(response.text);

    expect(llm.requests.length).toBe(before);
    expect(events.filter((e) => e.type === 'chunk')).toHaveLength(1);
    expect(replay.summary).toBe(first.summary);
    expect(replay.terminal).toMatchObject({
      type: 'done',
      status: first.terminal.status,
      sources: first.terminal.sources,
      ragConfig: { id: ragConfigId },
      stored: true,
    });
    expect(replay.terminal.ragConfig.apiKey).toBeUndefined();

    const rows = await options.dataSource.query(
      'SELECT id FROM rag_output WHERE search_query_id = $1',
      [searchQueryId],
    );
    expect(rows).toHaveLength(1);
  });

  it('(success) uses the saved sortKey/sortValue for the underlying search', async () => {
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
    const searchQueryId = await createSearch({
      q: 'kickoff',
      ragConfigId,
      sortKey: 'externalTimestamp',
      sortValue: 'asc',
    });
    const before = llm.requests.length;

    await summarize(searchQueryId).expect(200);

    const body = llm.bodies[llm.bodies.length - 1];
    const prompt = JSON.stringify(body.messages);
    // Ascending externalTimestamp - the earlier result must be numbered
    // first ([1]) rather than the default (most-recent-first) order.
    expect(prompt.indexOf('early planning')).toBeLessThan(
      prompt.indexOf('later follow-up'),
    );
    expect(llm.requests.slice(before)).toEqual(['/v1/messages']);
  });

  it('(success) does not create another search record', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const searchQueryId = await createSearch({ q: 'kickoff', ragConfigId });

    await summarize(searchQueryId).expect(200);
    await summarize(searchQueryId).expect(200);

    const rows = await options.dataSource.query('SELECT id FROM search_query');
    expect(rows.map((r) => r.id)).toEqual([searchQueryId]);
  });

  it('(success) skips the model call when the search finds nothing', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const searchQueryId = await createSearch({
      q: 'nonexistentterm',
      ragConfigId,
    });
    const before = llm.requests.length;

    const response = await summarize(searchQueryId).expect(200);
    const { summary, terminal } = collectSummary(response.text);

    expect(summary).toBe('');
    expect(terminal).toMatchObject({
      type: 'done',
      status: 'skipped from 0 results',
    });
    expect(llm.requests.length).toBe(before);
  });

  it('(success) returns a failed status when the provider errors, and keeps it', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    // Simulate a key revoked after the config was saved
    await options.dataSource.query(
      `UPDATE rag_config SET api_key = 'sk-revoked' WHERE id = $1`,
      [ragConfigId],
    );
    const searchQueryId = await createSearch({ q: 'kickoff', ragConfigId });

    const response = await summarize(searchQueryId).expect(200);
    const { summary, terminal } = collectSummary(response.text);

    expect(summary).toBe('');
    expect(terminal).toMatchObject({
      type: 'done',
      status: 'failed from 1 result',
      ragConfig: { id: ragConfigId },
    });
    expect(terminal.ragConfig.apiKey).toBeUndefined();

    // Generated once: the failure is the stored result, not retried.
    const before = llm.requests.length;
    const replay = collectSummary(
      (await summarize(searchQueryId).expect(200)).text,
    );
    expect(replay.terminal).toMatchObject({
      type: 'done',
      status: 'failed from 1 result',
      stored: true,
    });
    expect(llm.requests.length).toBe(before);
  });

  it('(error) summary_unavailable when a summary was started but never finished', async () => {
    const ragConfigId = await createRagConfigId();
    await createContent();
    const searchQueryId = await createSearch({ q: 'kickoff', ragConfigId });
    await options.dataSource.query(
      `INSERT INTO rag_output (user_id, search_query_id, rag_config_id, output)
       VALUES ($1, $2, $3, NULL)`,
      [user.id, searchQueryId, ragConfigId],
    );
    const before = llm.requests.length;

    const response = await summarize(searchQueryId).expect(200);
    const events = parseSseEvents(response.text);

    expect(events).toEqual([{ type: 'error', message: 'summary_unavailable' }]);
    expect(llm.requests.length).toBe(before);
  });

  // A real 404 isn't possible once the SSE stream has started (the 200
  // + headers are already committed) - this gets a 200 with a typed
  // 'error' event instead. See the controller's comment on this trade-off.
  it('(error) error event for a non-existent RAG config', async () => {
    const searchQueryId = await createSearch({
      q: 'kickoff',
      ragConfigId: NON_EXISTENT_ID,
    });
    const response = await summarize(searchQueryId).expect(200);
    const events = parseSseEvents(response.text);

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('error');
  });

  it('(success) summarizes with a RAG config another member of the organization made', async () => {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const otherRagConfigId = await createRagConfigId(other.cookie);
    await createContent();
    const searchQueryId = await createSearch({
      q: 'kickoff',
      ragConfigId: otherRagConfigId,
    });
    const before = llm.requests.length;

    const response = await summarize(searchQueryId).expect(200);
    const events = parseSseEvents(response.text);

    expect(events.map((event) => event.type)).not.toContain('error');
    expect(llm.requests.length).toBeGreaterThan(before);
  });

  it('(error) 400 when the search was created without a ragConfigId', async () => {
    const searchQueryId = await createSearch({ q: 'kickoff' });
    const response = await summarize(searchQueryId).expect(400);
    expect(JSON.stringify(response.body)).toContain('search_has_no_rag_config');
  });

  it("(error) 404 for another user's search", async () => {
    // The first test user owns the default organization, so always has `*`.
    // They search; a plain member tries to read it.
    const ragConfigId = await createRagConfigId(cookie);
    const searchQueryId = await createSearch({ q: 'kickoff', ragConfigId });
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    await asMember(options.dataSource, other.user.id);
    await summarize(searchQueryId, other.cookie).expect(404);
  });

  it('(error) 404 for a search that does not exist', async () => {
    await summarize(NON_EXISTENT_ID).expect(404);
  });

  it('(error) 400 when searchQueryId is missing or invalid', async () => {
    await summarize(undefined).expect(400);
    await summarize('not-a-uuid').expect(400);
  });

  it('(error) 403 if not authenticated', async () => {
    await summarize(NON_EXISTENT_ID, null).expect(403);
  });
});
