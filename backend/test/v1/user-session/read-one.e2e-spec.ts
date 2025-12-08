import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserSessionController (e2e)', () => {
  let options: any;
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

      expect(response.body.result.userId).toBe(user.id.toString());

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-session/${session.sessionId}`)
        .expect(403);
    });
  });
});
