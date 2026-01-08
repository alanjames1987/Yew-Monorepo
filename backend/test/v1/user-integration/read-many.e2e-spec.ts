import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController (e2e)', () => {
  let options: any;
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
          integrationId: 'hello-world',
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
      expect(response.body.results[0].integrationId).toBe('hello-world');
      expect(response.body.results[0].integrationDomain).toBe('hello-world');
      expect(response.body.results[0].credentials).not.toBeDefined();
      expect(response.body.results[0].config).toBeDefined();
      expect(response.body.results[0].meta).toBeDefined();
      expect(response.body.results[0].status).toBeDefined();
      expect(response.body.results[0].lastSyncAt).toBeDefined();
      expect(response.body.results[0].nextSyncAt).toBeDefined();
      expect(response.body.results[0].syncState).toBeDefined();
      expect(response.body.results[0].syncStatus).toBeDefined();
      expect(response.body.results[0].pollIntervalMinutes).toBeDefined();

      // credentials should not be returned
      expect(response.body.results[0].credentials).toBeUndefined();
    });

    it.skip('(success) only user-integrations owned by the user', async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationId: 'hello-world',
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

      expect(response.body.pagination.total).toBe(0);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration')
        .expect(403);
    });
  });
});
