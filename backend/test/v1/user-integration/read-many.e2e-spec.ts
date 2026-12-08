import { INestApplication } from '@nestjs/common';
import { shareWithAdmins } from '../../util/as-member';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie;
  let user;

  // Someone outside the organization: removed from the default one
  async function createOutsiderCookie(): Promise<string> {
    const outsider = await createUserAndSessionCookie({
      options,
      user: { ...userMock.user2, email: 'outsider@test.com' },
    });
    await options.dataSource.query(
      'DELETE FROM organization_user WHERE user_id = $1',
      [outsider.user.id],
    );
    return outsider.cookie;
  }

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('GET /v1/user-integration', () => {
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

    it('(success) no filters', async () => {
      await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const response = await request(app.getHttpServer())
        .get('/v1/user-integration')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userIntegration.readMany');

      expect(response.body.pagination.total).toBe(1);

      expect(response.body.results[0].id).toBeDefined();
      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      expect(response.body.results[0].userId).toBe(user.id);
      expect(response.body.results[0].integrationDomain).toBe('hello-world');
      expect(response.body.results[0].credentials).toEqual({});
      expect(response.body.results[0].config).toBeDefined();
      expect(response.body.results[0].lastSyncAt).toBeDefined();
      expect(response.body.results[0].nextSyncAt).toBeDefined();
      expect(response.body.results[0].syncState).toBeDefined();
      expect(response.body.results[0].syncStatus).toBeDefined();
      expect(response.body.results[0].pollIntervalMinutes).toBeDefined();

      // Only manifest-declared credential fields are returned (m63qIzLZ).
      expect(response.body.results[0].credentials).toEqual({});
    });

    it("(success) includes other organization members' integrations", async () => {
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

      const response = await request(app.getHttpServer())
        .get('/v1/user-integration')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('userIntegration.readMany');
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].id).toBe(otherIntegration.id);
      expect(response.body.results[0].userId).toBe(user2.id);
    });

    it('(success) filters by inUserIds and ninUserIds', async () => {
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

      const mine = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      // A single value arrives as a plain string, not an array
      const onlyMine = await request(app.getHttpServer())
        .get(`/v1/user-integration?inUserIds=${user.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(onlyMine.body.pagination.total).toBe(1);
      expect(onlyMine.body.results[0].id).toBe(mine.id);

      const notMine = await request(app.getHttpServer())
        .get(`/v1/user-integration?ninUserIds=${user.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(notMine.body.pagination.total).toBe(1);
      expect(notMine.body.results[0].id).toBe(otherIntegration.id);

      const both = await request(app.getHttpServer())
        .get(`/v1/user-integration?inUserIds=${user.id}&inUserIds=${user2.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(both.body.pagination.total).toBe(2);
    });

    it('(error) rejects the removed userId filter and non-uuid ids', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-integration?userId=${user.id}`)
        .set('Cookie', cookie)
        .expect(400);
      await request(app.getHttpServer())
        .get('/v1/user-integration?inUserIds=not-a-uuid')
        .set('Cookie', cookie)
        .expect(400);
    });

    it('(error) 403 for someone outside the organization', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration')
        .set('Cookie', await createOutsiderCookie())
        .expect(403);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration')
        .expect(403);
    });
  });
});
