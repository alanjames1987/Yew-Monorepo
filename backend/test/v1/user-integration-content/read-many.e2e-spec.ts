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

    it('(success) should return a list of integration content for the user', async () => {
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

    it('(success) only returns content owned by the user', async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const otherIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationId: 'hello-world',
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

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

      const response = await request(app.getHttpServer())
        .get('/v1/user-integration-content')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.pagination.total).toBe(0);
      expect(response.body.results).toEqual([]);
    });

    it('(error) should return 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration-content')
        .expect(403);
    });
  });
});
