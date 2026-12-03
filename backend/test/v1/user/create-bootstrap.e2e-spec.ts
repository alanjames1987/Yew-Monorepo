import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

describe('UserController Bootstrap (e2e)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};

  const mockData = {
    user: {
      name: 'Bootstrap User',
      email: 'bootstrap@test.com',
      password: 'password',
    },
    user2: {
      name: 'Second User',
      email: 'second@test.com',
      password: 'password',
    },
  };

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  // The first account goes into the first organization, created before it
  async function createFirstOrganization() {
    await request(app.getHttpServer())
      .post('/v1/organization/bootstrap')
      .send({ name: 'Acme' })
      .expect(201);
  }

  describe('POST /v1/user/bootstrap', () => {
    it('(status) returns canCreateFirstUser=true when no users exist', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/user/bootstrap-status')
        .expect(200);

      expect(response.body.operation).toBe('user.readBootstrapStatus');
      expect(response.body.result.deploymentMode).toBe('homelab');
      expect(response.body.result.canCreateFirstUser).toBe(true);
    });

    it('(status) returns canCreateFirstUser=false when users exist', async () => {
      await REPOSITORIES.user.save(REPOSITORIES.user.create(mockData.user));

      const response = await request(app.getHttpServer())
        .get('/v1/user/bootstrap-status')
        .expect(200);

      expect(response.body.result.deploymentMode).toBe('homelab');
      expect(response.body.result.canCreateFirstUser).toBe(false);
    });

    it('(success) creates first user when database is empty', async () => {
      await createFirstOrganization();
      const response = await request(app.getHttpServer())
        .post('/v1/user/bootstrap')
        .send({
          name: mockData.user.name,
          email: mockData.user.email,
          password: mockData.user.password,
        })
        .expect(201);

      expect(response.body.operation).toBe('user.createBootstrap');
      expect(response.body.result.id).toBeDefined();
      expect(response.body.result.name).toBe(mockData.user.name);
      expect(response.body.result.email).toBe(mockData.user.email);
      expect(response.body.result.password).toBeUndefined();
    });

    it('(error) returns 409 when first user already exists', async () => {
      await REPOSITORIES.user.save(REPOSITORIES.user.create(mockData.user));

      const response = await request(app.getHttpServer())
        .post('/v1/user/bootstrap')
        .send({
          name: mockData.user2.name,
          email: mockData.user2.email,
          password: mockData.user2.password,
        })
        .expect(409);

      expect(response.body.message).toBe('First user has already been created');
      expect(response.body.code).toBe('FIRST_USER_ALREADY_CREATED');
    });

    it('(error) returns 400 for invalid email', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user/bootstrap')
        .send({
          name: mockData.user.name,
          email: 'invalid-email',
          password: mockData.user.password,
        })
        .expect(400);

      expect(response.body.message).toStrictEqual(['email must be an email']);
    });

    it('(race condition) only one parallel request can create first user', async () => {
      await createFirstOrganization();
      const payload = {
        name: mockData.user.name,
        email: mockData.user.email,
        password: mockData.user.password,
      };

      const [responseOne, responseTwo] = await Promise.all([
        request(app.getHttpServer()).post('/v1/user/bootstrap').send(payload),
        request(app.getHttpServer()).post('/v1/user/bootstrap').send(payload),
      ]);

      const statuses = [responseOne.status, responseTwo.status].sort();
      expect(statuses).toStrictEqual([201, 409]);

      const conflictResponse =
        responseOne.status === 409 ? responseOne : responseTwo;
      expect(conflictResponse.body.code).toBe('FIRST_USER_ALREADY_CREATED');

      const userCount = await REPOSITORIES.user.count();
      expect(userCount).toBe(1);
    });
  });
});
