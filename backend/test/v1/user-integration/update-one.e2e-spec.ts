import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController updateOne (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let cookie: string;
  let user: any;
  let userIntegrationId: string;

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

  describe('PATCH /v1/user-integration/:id', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;

      const createResponse = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationId: mockData.integration.integrationDomain,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      userIntegrationId = createResponse.body.result.id;
    });

    afterEach(async () => {
      await App.clearDatabase();
    });

    it('(success) should update pollIntervalMinutes', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/user-integration/${userIntegrationId}`)
        .set('Cookie', cookie)
        .send({ pollIntervalMinutes: 30 })
        .expect(200);

      expect(response.body.operation).toBe('userIntegration.updateOne');
      expect(response.body.result.id).toBe(userIntegrationId);
      expect(response.body.result.pollIntervalMinutes).toBe(30);

      // credentials should not be returned
      expect(response.body.result.credentials).toBeUndefined();
    });

    it('(success) should update config and meta', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/user-integration/${userIntegrationId}`)
        .set('Cookie', cookie)
        .send({
          config: { seedUrl: 'https://example.com' },
          meta: { note: 'test' },
        })
        .expect(200);

      expect(response.body.result.config).toEqual({
        seedUrl: 'https://example.com',
      });
      expect(response.body.result.meta).toEqual({ note: 'test' });
    });

    it('(error) should return 404 for a non-existent user integration', async () => {
      await request(app.getHttpServer())
        .patch('/v1/user-integration/00000000-0000-0000-0000-000000000000')
        .set('Cookie', cookie)
        .send({ pollIntervalMinutes: 30 })
        .expect(404);
    });

    it('(error) should return 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .patch(`/v1/user-integration/${userIntegrationId}`)
        .send({ pollIntervalMinutes: 30 })
        .expect(403);
    });
  });
});
