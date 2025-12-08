import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

describe('UserController (e2e)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};
  let cookie;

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

  describe('GET /v1/user', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      user2: {
        name: 'test2',
        email: 'test2@test.com',
        password: 'password',
      },
    };

    beforeEach(async () => {
      // create a user for authentication
      await REPOSITORIES.user.save(REPOSITORIES.user.create(mockData.user));

      // create a session
      const sess = await request(app.getHttpServer())
        .post('/v1/user-session')
        .send({
          email: mockData.user.email,
          password: mockData.user.password,
        });

      cookie = sess.headers['set-cookie'][0];
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success) no filters', async () => {
      // create an additional user
      await REPOSITORIES.user.save(REPOSITORIES.user.create(mockData.user2));

      const response = await request(app.getHttpServer())
        .get('/v1/user')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('user.readMany');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
      });

      expect(response.body.total).toBe(2);

      // record 0

      expect(response.body.results[0].name).toBe(mockData.user2.name);
      expect(response.body.results[0].email).toBe(mockData.user2.email);

      expect(response.body.results[0].password).toBeUndefined();

      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      // record 1

      expect(response.body.results[1].name).toBe(mockData.user.name);
      expect(response.body.results[1].email).toBe(mockData.user.email);

      expect(response.body.results[1].password).toBeUndefined();

      expect(response.body.results[1].createdAt).toBeDefined();
      expect(response.body.results[1].updatedAt).toBeDefined();
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer()).get('/v1/user').expect(403);
    });
  });
});
