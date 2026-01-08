import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserController (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let cookie;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('GET /v1/user', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success) no filters', async () => {
      // create an additional user
      await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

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

      expect(response.body.pagination.total).toBe(2);

      // record 0

      expect(response.body.results[0].id).toBeDefined();
      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      expect(response.body.results[0].name).toBe(userMock.user2.name);
      expect(response.body.results[0].email).toBe(userMock.user2.email);
      expect(response.body.results[0].password).toBeUndefined();

      // record 1

      expect(response.body.results[1].id).toBeDefined();
      expect(response.body.results[1].createdAt).toBeDefined();
      expect(response.body.results[1].updatedAt).toBeDefined();

      expect(response.body.results[1].name).toBe(userMock.user.name);
      expect(response.body.results[1].email).toBe(userMock.user.email);
      expect(response.body.results[1].password).toBeUndefined();
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer()).get('/v1/user').expect(403);
    });
  });
});
