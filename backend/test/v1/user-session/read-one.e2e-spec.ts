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

  describe('GET /v1/user-session/:id', () => {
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

    it('(success)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/v1/user-session/${session.sessionId}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userSession.readOne');

      expect(response.body.result.sessionId).toBe(session.sessionId);

      expect(response.body.result.userId).toBe(user.id.toString());

      expect(response.body.result.id).toBe(session.id);
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });

    it("(error) should return 404 if trying to access another user's session", async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const session2 = await options.REPOSITORIES.userSession.save(
        options.REPOSITORIES.userSession.create({
          userId: user2.id,
          sessionId: 'test-session-2',
          expiresAt: new Date(Date.now() + 86400000), // 24 hours from now
        }),
      );

      await request(app.getHttpServer())
        .get(`/v1/user-session/${session2.sessionId}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) returns 404 for a non-existent session', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-session/00000000-0000-0000-0000-000000000000`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-session/${session.sessionId}`)
        .expect(403);
    });
  });
});
