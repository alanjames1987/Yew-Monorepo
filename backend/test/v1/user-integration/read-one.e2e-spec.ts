import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController (e2e)', () => {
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

    it('(success) returns a single user integration', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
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
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.userId).toBe(user.id);
      expect(response.body.result.integrationDomain).toBe('hello-world');
      expect(response.body.result.credentials).not.toBeDefined();
      expect(response.body.result.config).toBeDefined();
      expect(response.body.result.lastSyncAt).toBeDefined();
      expect(response.body.result.nextSyncAt).toBeDefined();
      expect(response.body.result.syncState).toBeDefined();
      expect(response.body.result.syncStatus).toBeDefined();
      expect(response.body.result.pollIntervalMinutes).toBeDefined();
    });

    it('(success) exposes only declared, non-secret credential values as settings (m63qIzLZ)', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          credentials: {
            username: 'alan',
            email: 'alan@example.com',
            api_key: 'super-secret',
            // Not declared in the manifest's controlFlow - must never leak.
            accessToken: 'oauth-token',
          },
        }),
      );

      const response = await request(app.getHttpServer())
        .get(`/v1/user-integration/${userIntegration.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.result.credentials).not.toBeDefined();
      expect(response.body.result.settings).toEqual({
        username: 'alan',
        email: 'alan@example.com',
      });
      expect(response.body.result.redactedSettings).toEqual(['api_key']);
      expect(JSON.stringify(response.body)).not.toContain('super-secret');
      expect(JSON.stringify(response.body)).not.toContain('oauth-token');
    });

    it("(error) should return 404 if trying to access another user's integration", async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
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

    it('(error) returns 404 for a non-existent user integration', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-integration/00000000-0000-0000-0000-000000000000`)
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
