import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationContentController (e2e)', () => {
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

  describe('GET /v1/user-integration-content/:id', () => {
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

    it('(success) should return a single piece of integration content', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationId: 'hello-world',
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
        .get(`/v1/user-integration-content/${userIntegrationContent.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userIntegrationContent.readOne');

      expect(response.body.result.id).toBe(userIntegrationContent.id);
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.userId).toBe(user.id);
      expect(response.body.result.userIntegrationId).toBe(userIntegration.id);
      expect(response.body.result.integrationDomain).toBe(
        userIntegrationContent.integrationDomain,
      );
      expect(response.body.result.content).toBeDefined();
      expect(response.body.result.contentSize).toBe(
        userIntegrationContent.contentSize,
      );
      expect(response.body.result.externalId).toBe(
        userIntegrationContent.externalId,
      );
      expect(response.body.result.externalTimestamp).toBeDefined();
    });

    it("(error) should return 404 if trying to access another user's content", async () => {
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

      const userIntegrationContent =
        await options.REPOSITORIES.userIntegrationContent.save(
          options.REPOSITORIES.userIntegrationContent.create({
            userId: user2.id,
            userIntegrationId: userIntegration.id,
            integrationDomain: 'hello-world',
            content: {},
            contentSize: 1,
            externalId: 'abcd',
            externalTimestamp: new Date(),
          }),
        );

      await request(app.getHttpServer())
        .get(`/v1/user-integration-content/${userIntegrationContent.id}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) should return 404 for non-existent content', async () => {
      await request(app.getHttpServer())
        .get(
          `/v1/user-integration-content/00000000-0000-0000-0000-000000000000`,
        )
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) should return 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .get(
          `/v1/user-integration-content/00000000-0000-0000-0000-000000000000`,
        )
        .expect(403);
    });
  });
});
