import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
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

    it('(success) creates a new user integration', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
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

      // Only manifest-declared credential fields are returned (m63qIzLZ) -
      // gmail declares none, so its stored token never comes back.
      expect(response.body.result.credentials).toEqual({});
      expect(JSON.stringify(response.body)).not.toContain('fake-token');
    });

    it('(success) allows multiple integrations of the same domain for one user', async () => {
      // No uniqueness constraint on (userId, integrationDomain) - a user can
      // have several integrations of the same domain (e.g. multiple
      // crawlers pointed at different sites). See the comment on
      // UserIntegrationEntity's indexes.
      const first = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      const second = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      expect(second.body.result.id).not.toBe(first.body.result.id);
      expect(second.body.result.integrationDomain).toBe(
        mockData.integration.integrationDomain,
      );
    });

    it('(error) returns 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .post('/v1/user-integration')
        .send({
          userId: user.id,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(403);
    });

    it('(error) returns 400 for an unregistered integration domain', async () => {
      await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationDomain: 'not-a-real-integration',
          credentials: mockData.integration.credentials,
        })
        .expect(400);
    });
  });
});
