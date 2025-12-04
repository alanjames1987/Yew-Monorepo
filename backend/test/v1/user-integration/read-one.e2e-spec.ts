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
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('GET /v1/user-integration/:id', () => {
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

    it('(success) should return a single user integration', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationId: 'hello-world',
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const response = await request(app.getHttpServer())
        .get(`/v1/user-integration/${userIntegration.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userIntegration.readOne');

      expect(response.body.result.id).toBe(userIntegration.id);
      expect(response.body.result.userId).toBe(user.id);
      expect(response.body.result.integrationId).toBe('hello-world');
      expect(response.body.result.integrationDomain).toBe('hello-world');
      expect(response.body.result.credentials).not.toBeDefined();
      expect(response.body.result.config).toBeDefined();
      expect(response.body.result.meta).toBeDefined();
      expect(response.body.result.status).toBeDefined();
      expect(response.body.result.lastSyncAt).toBeDefined();
      expect(response.body.result.nextSyncAt).toBeDefined();
      expect(response.body.result.syncState).toBeDefined();
      expect(response.body.result.syncStatus).toBeDefined();
      expect(response.body.result.pollIntervalMinutes).toBeDefined();

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });

    it("(error) should return 404 if trying to access another user's integration", async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationId: 'hello-world',
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      await request(app.getHttpServer())
        .get(`/v1/user-integration/${userIntegration.id}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) should return 404 for a non-existent user integration', async () => {
      const nonExistentId = '00000000-0000-0000-0000-000000000000';
      await request(app.getHttpServer())
        .get(`/v1/user-integration/${nonExistentId}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) throws 403 when not authenticated', async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationId: 'hello-world',
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      await request(app.getHttpServer())
        .get(`/v1/user-integration/${userIntegration.id}`)
        .expect(403);
    });
  });
});
