import { INestApplication } from '@nestjs/common';
import { shareWithAdmins } from '../../util/as-member';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationContentController (e2e)', () => {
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

  describe('GET /v1/user-integration-content', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success) returns a list of integration content for the user', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const userIntegrationContent =
        await options.REPOSITORIES.userIntegrationContent.save(
          options.REPOSITORIES.userIntegrationContent.create({
            userId: user.id,
            userIntegrationId: userIntegration.id,
            integrationDomain: 'hello-world',
            content: {},
            contentSize: 1,
            externalId: 'abcd',
            externalTimestamp: new Date(),
          }),
        );

      const response = await request(app.getHttpServer())
        .get('/v1/user-integration-content')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userIntegrationContent.readMany');

      expect(response.body.pagination.total).toBe(1);

      expect(response.body.results[0].id).toBe(userIntegrationContent.id);
      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();
    });

    // TODO: add test for filtering

    it("(success) includes other organization members' content, filtered by inUserIds/ninUserIds", async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const otherIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );
      await shareWithAdmins(options.dataSource, otherIntegration.id);

      await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user2.id,
          userIntegrationId: otherIntegration.id,
          integrationDomain: 'hello-world',
          content: {},
          contentSize: 1,
          externalId: 'other-user-content',
          externalTimestamp: new Date(),
        }),
      );

      // Members reach each other's content (Trello Is7LcIGz)
      const response = await request(app.getHttpServer())
        .get('/v1/user-integration-content')
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].userId).toBe(user2.id);

      const notTheirs = await request(app.getHttpServer())
        .get(`/v1/user-integration-content?ninUserIds[]=${user2.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(notTheirs.body.pagination.total).toBe(0);
    });

    it('(error) returns 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration-content')
        .expect(403);
    });

    describe('sorting', () => {
      async function createContent(
        externalId: string,
        externalTimestamp: Date | null,
        createdAtOverride?: Date,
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
            content: {},
            contentSize: 1,
            externalId,
            externalTimestamp,
          }),
        );

        // Simulate a backfill processing content out of real-world order -
        // our own insertion time (createdAt) deliberately diverges from
        // the content's real-world date (externalTimestamp) here.
        if (createdAtOverride) {
          await options.dataSource.query(
            'UPDATE user_integration_content SET created_at = $1 WHERE id = $2',
            [createdAtOverride, saved.id],
          );
        }

        return saved;
      }

      it('(success) defaults to externalTimestamp DESC, not insertion order', async () => {
        // Inserted oldest-content-last (as a real backfill might), so a
        // createdAt-based default would get this backwards.
        const newest = await createContent(
          'newest',
          new Date('2026-06-01'),
          new Date('2026-01-01'),
        );
        const oldest = await createContent(
          'oldest',
          new Date('2026-01-01'),
          new Date('2026-06-01'),
        );

        const response = await request(app.getHttpServer())
          .get('/v1/user-integration-content')
          .set('Cookie', cookie)
          .expect(200);

        expect(response.body.results.map((r: any) => r.id)).toEqual([
          newest.id,
          oldest.id,
        ]);
      });

      it('(success) puts rows with no externalTimestamp last', async () => {
        const dated = await createContent('dated', new Date('2026-01-01'));
        const undated = await createContent('undated', null);

        const response = await request(app.getHttpServer())
          .get('/v1/user-integration-content')
          .set('Cookie', cookie)
          .expect(200);

        expect(response.body.results.map((r: any) => r.id)).toEqual([
          dated.id,
          undated.id,
        ]);
      });

      it('(success) sorts by an explicit sortKey', async () => {
        const a = await createContent('a', new Date('2026-01-01'));
        const b = await createContent('b', new Date('2026-06-01'));

        const response = await request(app.getHttpServer())
          .get('/v1/user-integration-content')
          .query({ sortKey: 'externalTimestamp', sortValue: 'asc' })
          .set('Cookie', cookie)
          .expect(200);

        expect(response.body.results.map((r: any) => r.id)).toEqual([
          a.id,
          b.id,
        ]);
      });

      it('(error) 400 for an unsupported sort key', async () => {
        await request(app.getHttpServer())
          .get('/v1/user-integration-content')
          .query({ sortKey: 'content', sortValue: 'desc' })
          .set('Cookie', cookie)
          .expect(400);
      });

      it('(error) 400 when sortKey is given without sortValue', async () => {
        await request(app.getHttpServer())
          .get('/v1/user-integration-content')
          .query({ sortKey: 'externalTimestamp' })
          .set('Cookie', cookie)
          .expect(400);
      });
    });
  });
});
