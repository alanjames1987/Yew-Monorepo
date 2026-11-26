import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

// POST /v1/search-query starts the search chain (qpjOXRxe): it saves the
// search (q, filters, every config id) without running it and returns the id.
describe('SearchQueryController createOne (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie;
  let user;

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
    user = values.user;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  const fullBody = {
    q: 'what episode has gary run away',
    inUserIntegrationIds: ['11111111-1111-4111-8111-111111111111'],
    ninUserIntegrationIds: ['22222222-2222-4222-8222-222222222222'],
    createdAtFrom: '2026-01-01T00:00:00.000Z',
    embeddingConfigId: '33333333-3333-4333-8333-333333333333',
    rerankConfigId: '44444444-4444-4444-8444-444444444444',
    ragConfigId: '55555555-5555-4555-8555-555555555555',
    agentConfigId: '66666666-6666-4666-8666-666666666666',
    citationConfigId: '77777777-7777-4777-8777-777777777777',
  };

  it('(success) saves the search without running it and returns its id', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send(fullBody)
      .expect(201);

    expect(response.body.operation).toBe('searchQuery.createOne');
    const result = response.body.result;
    expect(result.id).toBeDefined();
    expect(result.source).toBe('api');
    expect(result.parentSearchQueryId).toBeNull();
    expect(result.query).toMatchObject(fullBody);

    const rows = await options.dataSource.query(
      'SELECT user_id, source, query, top_results, parent_search_query_id FROM search_query WHERE id = $1',
      [result.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(user.id);
    expect(rows[0].query).toMatchObject(fullBody);
    // Nothing has run yet, so there are no results to snapshot.
    expect(rows[0].top_results).toBeNull();
    expect(rows[0].parent_search_query_id).toBeNull();
  });

  it('(success) records the address from X-Forwarded-For, as a server searching for its visitors sends it', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .set('X-Forwarded-For', '203.0.113.7')
      .send({ q: 'install yew' })
      .expect(201);

    // Not part of the API response.
    expect(response.body.result).not.toHaveProperty('ipAddress');

    const rows = await options.dataSource.query(
      'SELECT ip_address FROM search_query WHERE id = $1',
      [response.body.result.id],
    );
    expect(rows[0].ip_address).toBe('203.0.113.7');
  });

  it('(success) takes the last X-Forwarded-For entry, so a client cannot spoof it through the proxy', async () => {
    // A public caller adds its own fake entry; the proxy (Traefik) appends
    // the real address. With one trusted hop, the last one wins.
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .set('X-Forwarded-For', '198.51.100.1, 203.0.113.9')
      .send({ q: 'install yew' })
      .expect(201);

    const rows = await options.dataSource.query(
      'SELECT ip_address FROM search_query WHERE id = $1',
      [response.body.result.id],
    );
    expect(rows[0].ip_address).toBe('203.0.113.9');
  });

  it('(success) records the connection address when there is no proxy header', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send({ q: 'install yew' })
      .expect(201);

    const rows = await options.dataSource.query(
      'SELECT ip_address FROM search_query WHERE id = $1',
      [response.body.result.id],
    );
    expect(rows[0].ip_address).toEqual(expect.any(String));
  });

  it('(success) the saved search reads back by id', async () => {
    const created = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send({ q: 'snail' })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get(`/v1/search-query/${created.body.result.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(response.body.result).toMatchObject({
      id: created.body.result.id,
      query: { q: 'snail' },
      parentSearchQueryId: null,
    });
  });

  it('(error) rejects pagination and debug, which are not part of a search', async () => {
    // Paging belongs on GET /v1/search/results; an undeclared field is a 400
    // that names it, not silently dropped (cVrifxC4).
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send({ q: 'snail', skip: 20 })
      .expect(400);
    expect(JSON.stringify(response.body)).toContain(
      'property skip should not exist',
    );
  });

  it('(error) throws 400 when q is missing', async () => {
    await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send({ ragConfigId: fullBody.ragConfigId })
      .expect(400);
  });

  it('(error) throws 400 when a config id is not a UUID', async () => {
    await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send({ q: 'snail', ragConfigId: 'not-a-uuid' })
      .expect(400);
  });

  it('(error) throws 403 when not authenticated', async () => {
    await request(app.getHttpServer())
      .post('/v1/search-query')
      .send({ q: 'snail' })
      .expect(403);
  });
});
