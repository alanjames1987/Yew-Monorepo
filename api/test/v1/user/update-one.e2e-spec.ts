import { INestApplication } from '@nestjs/common';

import * as request from 'supertest';

import { uuidv7 } from 'uuidv7';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('UserController (e2e)', () => {
  let app: INestApplication;
  // let MODELS: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    // MODELS = options.MODELS;
  });

  afterAll(async () => {
    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('POST /v1/user', () => {
    const mockData = {
      user: {
        _id: uuidv7(),
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
    };

    beforeEach(async () => {
      // clean up
      // create some users
    });

    afterEach(async () => {
      // clean up
    });

    it('(PATCH) /v1/user/:id', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/user/${mockData.user._id}`)
        .send({
          name: mockData.user.name,
          email: mockData.user.email,
          password: mockData.user.password,
        })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBeDefined();
      expect(response.body.result).toBeDefined();

      // body values

      expect(response.body.operation).toEqual('updateOne.user');

      // expect(response.body.result.name).toEqual(mockData.user.name);
      // expect(response.body.result.email).toEqual(mockData.user.email);
      // expect(response.body.result.password).toBeUndefined();
    });
  });
});
