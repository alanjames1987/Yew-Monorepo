import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUser } from '../../util/user.mock';

describe('UserSessionController (POST)', () => {
  let options: any;
  let app: INestApplication;
  const REPOSITORIES: any = {};

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('POST /v1/user-session', () => {
    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success)', async () => {
      // create a user
      const user = await createUser({
        options: options,
        user: userMock.user,
      });

      // create a second user to test that the correct user is logged in
      await createUser({
        options: options,
        user: userMock.user2,
      });

      const response = await request(app.getHttpServer())
        .post('/v1/user-session')
        .send({
          email: userMock.user.email,
          password: userMock.user.password,
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userSession.createOne');

      expect(response.body.result.id).toBeDefined();
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.sessionId).toBeDefined();
      expect(response.body.result.userId).toBe(user.id.toString());
    });
  });
});
