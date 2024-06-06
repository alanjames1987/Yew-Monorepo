import { INestApplication } from '@nestjs/common';

import * as request from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('UserController (e2e)', () => {
  let app: INestApplication;
  let MODELS: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    MODELS = options.MODELS;

    // clean up from any previous tests
    await MODELS.user.deleteMany({});
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await MODELS.user.deleteMany({});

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

    afterEach(async () => {
      // clean up between tests
      await MODELS.user.deleteMany({});
    });

    it('(success) valid values', async () => {
      // create a user
      const user = await MODELS.user.create(mockData.user);

      const response = await request(app.getHttpServer())
        .patch(`/v1/user/${user._id}`)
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

      expect(response.body.operation).toEqual('updateOne.user');

      expect(response.body.result.name).toEqual(mockData.userUpdate.name);
      expect(response.body.result.email).toEqual(mockData.user.email);

      expect(response.body.result.password).toBeUndefined();

      expect(response.body.result.lastActiveAt).toBe(null);

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });
  });
});
