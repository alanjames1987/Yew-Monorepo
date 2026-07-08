import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let cookie: string;
  let user: any;

  const mockData = {
    integration: {
      integrationDomain: 'gmail',
      credentials: { token: 'fake-token' },
    },
  };

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('POST /v1/user-integration', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;
    });

    afterEach(async () => {
      // Clear database after each test
      await App.clearDatabase();
    });

    it('(success) should create a new user integration', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationId: mockData.integration.integrationDomain,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      expect(response.body.operation).toBe('userIntegration.createOne');

      expect(response.body.result.id).toBeDefined();
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.userId).toBe(user.id);

      expect(response.body.result.integrationDomain).toBe(
        mockData.integration.integrationDomain,
      );
      expect(response.body.result.status).toBe('pending');

      // credentials should not be returned
      expect(response.body.result.credentials).toBeUndefined();
    });

    it('(success) should allow multiple integrations of the same domain for one user', async () => {
      // No uniqueness constraint on (userId, integrationId) - a user can
      // have several integrations of the same domain (e.g. multiple
      // crawlers pointed at different sites). See the comment on
      // UserIntegrationEntity's indexes.
      const first = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationId: mockData.integration.integrationDomain,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      const second = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationId: mockData.integration.integrationDomain,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      expect(second.body.result.id).not.toBe(first.body.result.id);
      expect(second.body.result.integrationDomain).toBe(
        mockData.integration.integrationDomain,
      );
    });

    it('(error) should return 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .post('/v1/user-integration')
        .send({
          userId: user.id,
          integrationId: mockData.integration.integrationDomain,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(403);
    });
  });
});
