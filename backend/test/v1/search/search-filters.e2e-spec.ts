import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import {
  indexContentForSearch,
  clearSearchIndices,
} from '../../util/index-content-for-search';

// A search's filters, paging and sort, through the saved-search flow
// (qpjOXRxe): POST /v1/search-query saves q + filters, GET /v1/search/results
// runs one page of it. (Was GET /v1/search, removed by qpjOXRxe.)
describe('Saved search filters (e2e)', () => {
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

  // Saves the search (everything but the page) and runs one page of it.
  async function runSearch(
    params: Record<string, any>,
    as: string | null = cookie,
  ) {
    const { skip, limit, ...search } = params;
    const created = request(app.getHttpServer())
      .post('/v1/search-query')
      .send(search);
    const createdResponse = await (as ? created.set('Cookie', as) : created);
    if (createdResponse.status !== 201) {
      return createdResponse;
    }
    const results = request(app.getHttpServer())
      .get('/v1/search/results')
      .query({
        searchQueryId: createdResponse.body.result.id,
        ...(skip !== undefined ? { skip } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
    return as ? results.set('Cookie', as) : results;
  }

  describe('POST /v1/search-query + GET /v1/search/results', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;
    });

    afterEach(async () => {
      // clean up between tests - OpenSearch content too, since
      // App.clearDatabase() only truncates Postgres and this file now
      // indexes fixture content via indexContentForSearch().
      await App.clearDatabase();
      await clearSearchIndices(app);
    });

    it('(success) search with query string', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      // Create content with searchable text - long enough for ts_headline
      // to extract a real fragment around the match, rather than just
      // echoing back the whole (very short) text unchanged.
      const searchableText =
        'Project kickoff notes. Hello world was the phrase the team used ' +
        'as a placeholder title before the real project name was chosen ' +
        'during the planning meeting on Friday.';

      const hello = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: { message: 'Hello world' },
          searchableText,
          externalId: 'hello-1',
          externalTimestamp: new Date(),
        }),
      );
      await indexContentForSearch(app, hello);

      const goodbye = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: { message: 'Goodbye world' },
          searchableText: 'Goodbye world',
          externalId: 'goodbye-1',
          externalTimestamp: new Date(),
        }),
      );
      await indexContentForSearch(app, goodbye);

      const response = await runSearch({ q: 'Hello' });
      expect(response.status).toBe(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBe('search.readMany');
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].searchableText).toBe(searchableText);
      // OpenSearch's highlight feature wraps the matched term in
      // <em>...</em> by default (no pre_tags/post_tags override - see
      // searchOpenSearch()) - asserting on that directly, rather than
      // snippet length, since a highlighted short source text can end up
      // *longer* than the raw text once markup is added.
      expect(response.body.results[0].snippet).toContain('<em>Hello</em>');
      expect(response.body.results[0].content.summary).toBeUndefined();
    });

    it('(success) search with date range filters', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const oldDate = new Date('2024-01-01');
      const recentDate = new Date('2024-12-01');

      const oldContent = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: { message: 'Old content' },
          searchableText: 'Old content',
          externalId: 'old-1',
          externalTimestamp: oldDate,
        }),
      );
      await indexContentForSearch(app, oldContent);

      const recentContent =
        await options.REPOSITORIES.userIntegrationContent.save(
          options.REPOSITORIES.userIntegrationContent.create({
            userId: user.id,
            userIntegrationId: userIntegration.id,
            integrationDomain: 'hello-world',
            content: { message: 'Recent content' },
            searchableText: 'Recent content',
            externalId: 'recent-1',
            externalTimestamp: recentDate,
          }),
        );
      await indexContentForSearch(app, recentContent);

      const response = await runSearch({
        q: 'content',
        createdAtFrom: new Date('2024-11-01').toISOString(),
      });
      expect(response.status).toBe(200);

      expect(response.body.operation).toBe('search.readMany');
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].searchableText).toBe('Recent content');
    });

    it('(success) search with inUserIntegrationIds filter', async () => {
      const userIntegration1 = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const userIntegration2 = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const content1 = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration1.id,
          integrationDomain: 'hello-world',
          content: { message: 'Integration 1 content' },
          searchableText: 'Integration 1 content',
          externalId: 'int1-1',
          externalTimestamp: new Date(),
        }),
      );
      await indexContentForSearch(app, content1);

      const content2 = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration2.id,
          integrationDomain: 'hello-world',
          content: { message: 'Integration 2 content' },
          searchableText: 'Integration 2 content',
          externalId: 'int2-1',
          externalTimestamp: new Date(),
        }),
      );
      await indexContentForSearch(app, content2);

      const response = await runSearch({
        q: 'Integration',
        inUserIntegrationIds: [userIntegration1.id],
      });
      expect(response.status).toBe(200);

      expect(response.body.operation).toBe('search.readMany');
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].searchableText).toBe(
        'Integration 1 content',
      );
    });

    it('(success) search with ninUserIntegrationIds filter', async () => {
      const userIntegration1 = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const userIntegration2 = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const content1 = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration1.id,
          integrationDomain: 'hello-world',
          content: { message: 'Integration 1 content' },
          searchableText: 'Integration 1 content',
          externalId: 'int1-1',
          externalTimestamp: new Date(),
        }),
      );
      await indexContentForSearch(app, content1);

      const content2 = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration2.id,
          integrationDomain: 'hello-world',
          content: { message: 'Integration 2 content' },
          searchableText: 'Integration 2 content',
          externalId: 'int2-1',
          externalTimestamp: new Date(),
        }),
      );
      await indexContentForSearch(app, content2);

      const response = await runSearch({
        q: 'Integration',
        ninUserIntegrationIds: [userIntegration1.id],
      });
      expect(response.status).toBe(200);

      expect(response.body.operation).toBe('search.readMany');
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].searchableText).toBe(
        'Integration 2 content',
      );
    });

    it('(success) search with pagination', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      // Create 5 content items
      for (let i = 1; i <= 5; i++) {
        const saved = await options.REPOSITORIES.userIntegrationContent.save(
          options.REPOSITORIES.userIntegrationContent.create({
            userId: user.id,
            userIntegrationId: userIntegration.id,
            integrationDomain: 'hello-world',
            content: { message: `Content ${i}` },
            searchableText: `Content ${i}`,
            externalId: `content-${i}`,
            externalTimestamp: new Date(),
          }),
        );
        await indexContentForSearch(app, saved);
      }

      const response = await runSearch({ q: 'Content', skip: 0, limit: 2 });
      expect(response.status).toBe(200);

      expect(response.body.operation).toBe('search.readMany');
      expect(response.body.pagination.total).toBe(5);
      expect(response.body.results.length).toBe(2);
    });

    it('(error) throws 400 when q is missing', async () => {
      const response = await runSearch({});
      expect(response.status).toBe(400);
    });

    it('(error) throws 403 when not authenticated', async () => {
      const response = await runSearch({ q: 'test' }, null);
      expect(response.status).toBe(403);
    });

    it('(error) GET /v1/search no longer exists', async () => {
      await request(app.getHttpServer())
        .get('/v1/search')
        .query({ q: 'test' })
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(success) sorts by externalTimestamp ascending', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const older = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: {},
          searchableText: 'sortable content older',
          externalId: 'sortable-older',
          externalTimestamp: new Date('2026-01-01'),
        }),
      );

      const newer = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: {},
          searchableText: 'sortable content newer',
          externalId: 'sortable-newer',
          externalTimestamp: new Date('2026-06-01'),
        }),
      );
      await indexContentForSearch(app, older);
      await indexContentForSearch(app, newer);

      const response = await runSearch({
        q: 'sortable',
        sortKey: 'externalTimestamp',
        sortValue: 'asc',
      });
      expect(response.status).toBe(200);

      expect(response.body.results.map((r: any) => r.id)).toEqual([
        older.id,
        newer.id,
      ]);
    });
  });
});
