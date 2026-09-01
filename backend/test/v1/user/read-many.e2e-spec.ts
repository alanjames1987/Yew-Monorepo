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

    it("(success) no filters - only returns the caller's own account", async () => {
      // create an additional user - should never appear in the results
      // below. No roles/admin concept yet, so a logged-in user may only
      // ever see their own account.
      const user2 = await options.REPOSITORIES.user.save(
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

      expect(response.body.pagination.total).toBe(1);

      expect(response.body.results[0].id).toBeDefined();
      expect(response.body.results[0].id).not.toBe(user2.id);
      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      expect(response.body.results[0].name).toBe(userMock.user.name);
      expect(response.body.results[0].email).toBe(userMock.user.email);
      expect(response.body.results[0].password).toBeUndefined();
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer()).get('/v1/user').expect(403);
    });
  });
});
