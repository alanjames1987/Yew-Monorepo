import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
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

    it('(success) no filters - returns every user, not just the caller', async () => {
      // No roles/admin concept yet - any authenticated caller can list
      // every user (see UserService.readMany).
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

      expect(response.body.pagination.total).toBe(2);

      const resultIds = response.body.results.map((result: any) => result.id);
      expect(resultIds).toContain(user2.id);

      for (const result of response.body.results) {
        expect(result.id).toBeDefined();
        expect(result.createdAt).toBeDefined();
        expect(result.updatedAt).toBeDefined();
        expect(result.password).toBeUndefined();
      }

      const otherResult = response.body.results.find(
        (result: any) => result.id === user2.id,
      );
      expect(otherResult.name).toBe(userMock.user2.name);
      expect(otherResult.email).toBe(userMock.user2.email);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer()).get('/v1/user').expect(403);
    });
  });
});
