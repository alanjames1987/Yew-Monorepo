import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

describe.skip('UserIntegrationController (e2e)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};
  let cookie: string;
  let user: any;

  const mockData = {
    user: {
      name: 'test',
      email: 'test-user-integration@test.com',
      password: 'password',
    },
    integration: {
      integrationDomain: 'gmail',
      credentials: { token: 'fake-token' },
    },
  };

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;
    await App.clearDatabase();

    // Create user and session for authentication
    user = await REPOSITORIES.user.save(
      REPOSITORIES.user.create(mockData.user),
    );
    const sess = await request(app.getHttpServer())
      .post('/v1/user-session')
      .send({
        email: mockData.user.email,
        password: mockData.user.password,
      });
    cookie = sess.headers['set-cookie'][0];
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  afterEach(async () => {
    // Clear database after each test
    await App.clearDatabase();

    // Recreate user and session since clearDatabase wipes everything
    user = await REPOSITORIES.user.save(
      REPOSITORIES.user.create(mockData.user),
    );
    const sess = await request(app.getHttpServer())
      .post('/v1/user-session')
      .send({
        email: mockData.user.email,
        password: mockData.user.password,
      });
    cookie = sess.headers['set-cookie'][0];
  });

  describe('POST /v1/user-integration', () => {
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
      const result = response.body.result;
      expect(result.userId).toBe(user.id);
      expect(result.integrationDomain).toBe(
        mockData.integration.integrationDomain,
      );
      expect(result.status).toBe('pending');
      // Credentials should not be returned
      expect(result.credentials).toBeUndefined();
    });

    it('(error) should return 409 if integration already exists for the user', async () => {
      // Create the integration first
      await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationId: mockData.integration.integrationDomain,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      // Attempt to create it again
      const response = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          userId: user.id,
          integrationId: mockData.integration.integrationDomain,
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(409);

      expect(response.body.message).toContain('already exists');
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
