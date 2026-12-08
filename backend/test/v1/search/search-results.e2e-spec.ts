import { INestApplication } from '@nestjs/common';
import { shareWithAdmins } from '../../util/as-member';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import {
  indexContentForSearch,
  clearSearchIndices,
} from '../../util/index-content-for-search';
import { asMember } from '../../util/as-member';

// GET /v1/search/results runs a saved search (qpjOXRxe). q, filters and
// configs come from the search_query row; only the page is passed in.
describe('SearchController results (e2e)', () => {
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
    await clearSearchIndices(app);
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
    await clearSearchIndices(app);
  });

  // organizationId defaults to the owner's (the default organization)
  async function seedIntegration(userId: string, name: string) {
    return options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        integrationDomain: 'hello-world',
        name,
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );
  }

  async function seedContent(
    userId: string,
    userIntegrationId: string,
    externalId: string,
    searchableText: string,
  ) {
    const content = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId,
        userIntegrationId,
        integrationDomain: 'hello-world',
        content: { title: externalId, body: searchableText },
        searchableText,
        externalId,
        externalTimestamp: new Date(),
      }),
    );
    await indexContentForSearch(app, content);
    return content;
  }

  async function createSearch(body: Record<string, any>): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send(body)
      .expect(201);
    return response.body.result.id;
  }

  async function topResults(id: string) {
    const rows = await options.dataSource.query(
      'SELECT top_results FROM search_query WHERE id = $1',
      [id],
    );
    return rows[0].top_results;
  }

  async function searchQueryCount(): Promise<number> {
    const rows = await options.dataSource.query(
      'SELECT count(*)::int AS c FROM search_query',
    );
    return rows[0].c;
  }

  it('(success) runs the saved q and filters', async () => {
    const included = await seedIntegration(user.id, 'Included');
    const excluded = await seedIntegration(user.id, 'Excluded');
    const kept = await seedContent(
      user.id,
      included.id,
      'kept',
      'Gary the snail ran away from home',
    );
    await seedContent(
      user.id,
      excluded.id,
      'filtered',
      'Gary the snail ran away again',
    );

    const id = await createSearch({
      q: 'snail',
      inUserIntegrationIds: [included.id],
    });

    const response = await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: id })
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.searchQueryId).toBe(id);
    expect(response.body.pagination.total).toBe(1);
    expect(response.body.results.map((r) => r.id)).toEqual([kept.id]);
  });

  it("(success) finds other members' content, not a non-member's", async () => {
    // Members reach each other's content through membership (Trello Is7LcIGz)
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    // They share it with a team the searcher is on (Trello 8rgMr2wW)
    const theirs = await seedIntegration(other.user.id, 'Theirs');
    await shareWithAdmins(options.dataSource, theirs.id);
    const shared = await seedContent(
      other.user.id,
      theirs.id,
      'shared',
      'Gary the snail ran away from home',
    );

    const outsider = await createUserAndSessionCookie({
      options,
      user: { ...userMock.user2, email: 'outsider@test.com' },
    });
    await options.dataSource.query(
      'DELETE FROM organization_user WHERE user_id = $1',
      [outsider.user.id],
    );
    await seedContent(
      outsider.user.id,
      (await seedIntegration(outsider.user.id, 'Away')).id,
      'elsewhere',
      'Gary the snail ran away again',
    );

    const id = await createSearch({ q: 'snail' });

    const response = await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: id })
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.results.map((r) => r.id)).toEqual([shared.id]);
  });

  it('(success) saves topResults on the first page-1 request only', async () => {
    const integration = await seedIntegration(user.id, 'Source');
    const first = await seedContent(
      user.id,
      integration.id,
      'first',
      'snail snail snail',
    );
    const id = await createSearch({ q: 'snail' });

    await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: id })
      .set('Cookie', cookie)
      .expect(200);
    const snapshot = await topResults(id);
    expect(snapshot).toEqual([
      { contentId: first.id, integrationDomain: 'hello-world', rank: 0 },
    ]);

    // New matching content, then page 1 again: results change, but the
    // snapshot taken when the search first ran does not.
    await seedContent(user.id, integration.id, 'second', 'snail snail');
    const again = await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: id })
      .set('Cookie', cookie)
      .expect(200);
    expect(again.body.pagination.total).toBe(2);
    expect(await topResults(id)).toEqual(snapshot);
  });

  it('(success) a later page does not save topResults', async () => {
    const integration = await seedIntegration(user.id, 'Source');
    await seedContent(user.id, integration.id, 'a', 'snail one');
    await seedContent(user.id, integration.id, 'b', 'snail two');
    const id = await createSearch({ q: 'snail' });

    const response = await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: id, skip: 1, limit: 1 })
      .set('Cookie', cookie)
      .expect(200);
    expect(response.body.results).toHaveLength(1);
    expect(await topResults(id)).toBeNull();
  });

  it('(success) paging reuses the search instead of creating new ones', async () => {
    const integration = await seedIntegration(user.id, 'Source');
    await seedContent(user.id, integration.id, 'a', 'snail one');
    const id = await createSearch({ q: 'snail' });

    for (const skip of [0, 10, 20, 0]) {
      await request(app.getHttpServer())
        .get('/v1/search/results')
        .query({ searchQueryId: id, skip })
        .set('Cookie', cookie)
        .expect(200);
    }
    expect(await searchQueryCount()).toBe(1);
  });

  it("(error) throws 404 for another user's search", async () => {
    // The first test user owns the default organization, so always has `*`.
    // They search; a plain member tries to read it.
    const response = await request(app.getHttpServer())
      .post('/v1/search-query')
      .set('Cookie', cookie)
      .send({ q: 'snail' })
      .expect(201);
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    await asMember(options.dataSource, other.user.id);

    await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: response.body.result.id })
      .set('Cookie', other.cookie)
      .expect(404);
  });

  it('(error) throws 404 for a search that does not exist', async () => {
    await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: '123e4567-e89b-42d3-a456-426614174000' })
      .set('Cookie', cookie)
      .expect(404);
  });

  it('(error) throws 400 without a valid searchQueryId', async () => {
    await request(app.getHttpServer())
      .get('/v1/search/results')
      .set('Cookie', cookie)
      .expect(400);
    await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: 'not-a-uuid' })
      .set('Cookie', cookie)
      .expect(400);
  });

  it('(error) throws 403 when not authenticated', async () => {
    await request(app.getHttpServer())
      .get('/v1/search/results')
      .query({ searchQueryId: '123e4567-e89b-42d3-a456-426614174000' })
      .expect(403);
  });
});
