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

  describe('DELETE /v1/user-session/:id', () => {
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
        .delete(`/v1/user-session/${session.sessionId}`)
        .set('Cookie', cookie)
        .expect(204);

      expect(response.body).toBeDefined();

      // supertest interprets an empty body as an empty object
      expect(response.body).toStrictEqual({});

      // check that the record was deleted (hard delete, not soft delete)
      const recordAfterDelete = await options.REPOSITORIES.userSession.findOne({
        where: { sessionId: session.sessionId },
      });

      // Record should not exist after hard delete
      expect(recordAfterDelete).toBeNull();
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .delete(`/v1/user-session/${session.sessionId}`)
        .expect(403);
    });
  });
});
