import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserSessionController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let user;
  let cookie;
  let session;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('GET /v1/user-session', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;
      session = values.session;
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success) no filters', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/user-session')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userSession.readMany');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
      });

      expect(response.body.pagination.total).toBe(1);

      // record 0

      expect(response.body.results[0].id).toBeDefined();
      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      expect(response.body.results[0].sessionId).toBeDefined();

      expect(response.body.results[0].userId).toBe(user.id.toString());
    });

    it('(success) only return sessions from the current user', async () => {
      // create additional users
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const user3 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create({
          name: 'test3',
          email: 'test3@test.com',
          password: 'password',
        }),
      );

      // create a session for the additional users

      await options.REPOSITORIES.userSession.save(
        options.REPOSITORIES.userSession.create({
          userId: user2.id,
          sessionId: '2',
          expiresAt: new Date(),
        }),
      );

      await options.REPOSITORIES.userSession.save(
        options.REPOSITORIES.userSession.create({
          userId: user3.id,
          sessionId: '3',
          expiresAt: new Date(),
        }),
      );

      // use the first user to get all sessions
      const response = await request(app.getHttpServer())
        .get('/v1/user-session')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userSession.readMany');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
      });

      expect(response.body.pagination.total).toBe(1);

      // record 0

      expect(response.body.results[0].id).toBeDefined();
      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      expect(response.body.results[0].sessionId).toBeDefined();

      expect(response.body.results[0].userId).toBe(user.id.toString());
    });

    it("(success) an admin's userId filter leaves only their own", async () => {
      // user owns the organization, so holds `*`, which reaches everyone's
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });

      const everyone = await request(app.getHttpServer())
        .get('/v1/user-session')
        .set('Cookie', cookie)
        .expect(200);
      expect(everyone.body.results.map((r) => r.userId).sort()).toEqual(
        [user.id, other.user.id].sort(),
      );

      const mine = await request(app.getHttpServer())
        .get('/v1/user-session')
        .query({ userId: user.id })
        .set('Cookie', cookie)
        .expect(200);
      expect(mine.body.pagination.total).toBe(1);
      expect(mine.body.results[0].userId).toBe(user.id);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer()).get('/v1/user-session').expect(403);
    });
  });
});
