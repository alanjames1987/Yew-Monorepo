import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserController (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let user;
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

  describe('GET /v1/user/:id', () => {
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

    it('(success) valid values', async () => {
      const response = await request(app.getHttpServer())
        .get(`/v1/user/${user.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('user.readOne');

      expect(response.body.result.id).toBe(user.id);
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.name).toBe(userMock.user.name);
      expect(response.body.result.email).toBe(userMock.user.email);
      expect(response.body.result.password).toBeUndefined();
    });

    it("(success) should be able to view another user's profile", async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const response = await request(app.getHttpServer())
        .get(`/v1/user/${user2.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      expect(response.body.operation).toBe('user.readOne');

      expect(response.body.result.id).toBe(user2.id);
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.name).toBe(userMock.user2.name);
      expect(response.body.result.email).toBe(userMock.user2.email);
      expect(response.body.result.password).toBeUndefined();
    });

    it('(error) should return 404 for a non-existent user', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user/00000000-0000-0000-0000-000000000000`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer()).get(`/v1/user/${user.id}`).expect(403);
    });
  });
});
