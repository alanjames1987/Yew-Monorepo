import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from '../../util/app.module';

describe('UserController (e2e)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;

    // clean up from any previous tests
    await App.clearDatabase();
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await App.clearDatabase();

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('POST /v1/user/:id', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      userUpdate: {
        name: 'test updated',
        email: 'test-updated@test.com',
        password: 'password-updated',
      },
    };

    let user;
    let cookie;

    beforeEach(async () => {
      // create a user
      user = await REPOSITORIES.user.save(
        REPOSITORIES.user.create(mockData.user),
      );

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

    it('(success) valid values', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/user/${user.id}`)
        .set('Cookie', cookie)
        .send({
          name: mockData.userUpdate.name,
          email: mockData.userUpdate.email,
          password: mockData.userUpdate.password,
        })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBeDefined();
      expect(response.body.result).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('user.updateOne');

      expect(response.body.result.name).toBe(mockData.userUpdate.name);
      expect(response.body.result.email).toBe(mockData.user.email);

      expect(response.body.result.password).toBeUndefined();

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });
  });
});
