import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from '../../util/app.module';

describe('SessionController (POST)', () => {
  let app: INestApplication;
  let MODELS: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    MODELS = options.MODELS;

    // clean up from any previous tests
    await MODELS.user.deleteMany({});
    await MODELS.session.deleteMany({});
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await MODELS.user.deleteMany({});
    await MODELS.session.deleteMany({});

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('POST /v1/session', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      user2: {
        name: 'test',
        email: 'test2@test.com',
        password: 'password',
      },
    };

    afterEach(async () => {
      // clean up between tests
      await MODELS.user.deleteMany({});
      await MODELS.session.deleteMany({});
    });

    it.skip('(success)', async () => {
      // create a user
      const user = await MODELS.user.create(mockData.user);

      // create a second user to test the correct user is logged in
      await MODELS.user.create(mockData.user2);

      const response = await request(app.getHttpServer())
        .post('/v1/session')
        .send({
          email: mockData.user.email,
          password: mockData.user.password,
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('createOne.session');

      expect(response.body.result.userId).toBe(user._id.toString());

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });
  });
});
