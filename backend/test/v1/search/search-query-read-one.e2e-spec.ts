import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { asMember } from '../../util/as-member';

// GET /v1/search-query/:id - lets the Search History page restore an open item
// from #/search-query?id=... on a hard refresh (mR5ZwVFt).
describe('SearchQueryController readOne (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  async function insertSearchQuery(userId: string): Promise<string> {
    const rows = await options.dataSource.query(
      `INSERT INTO search_query (user_id, organization_id, query, source)
       VALUES ($1, (SELECT organization_id FROM organization_user
         WHERE user_id = $1 ORDER BY created_at LIMIT 1), $2, 'api')
       RETURNING id`,
      [userId, JSON.stringify({ q: 'gary run away' })],
    );
    return rows[0].id;
  }

  it('(success) reads one of your own search queries', async () => {
    const { cookie, user } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    const id = await insertSearchQuery(user.id);

    const response = await request(app.getHttpServer())
      .get(`/v1/search-query/${id}`)
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.operation).toBe('searchQuery.readOne');
    expect(response.body.result).toMatchObject({
      id,
      source: 'api',
      query: { q: 'gary run away' },
    });
    expect(response.body.result.createdAt).toBeDefined();
  });

  it("(error) throws 404 for another user's search query", async () => {
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const id = await insertSearchQuery(other.user.id);

    const reader = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    // a plain member: an admin with `*` would reach it through .others
    await asMember(options.dataSource, reader.user.id);
    const { cookie } = reader;

    await request(app.getHttpServer())
      .get(`/v1/search-query/${id}`)
      .set('Cookie', cookie)
      .expect(404);
  });

  it('(error) throws 400 for a malformed id', async () => {
    const { cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    await request(app.getHttpServer())
      .get('/v1/search-query/not-a-uuid')
      .set('Cookie', cookie)
      .expect(400);
  });

  it('(error) throws 403 when not authenticated', async () => {
    await request(app.getHttpServer())
      .get('/v1/search-query/123e4567-e89b-42d3-a456-426614174000')
      .expect(403);
  });
});
