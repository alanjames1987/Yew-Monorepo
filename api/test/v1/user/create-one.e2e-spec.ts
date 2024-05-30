import { INestApplication } from '@nestjs/common';

import * as request from 'supertest';

import { uuidv7 } from 'uuidv7';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('UserController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await App.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /v1/user', () => {
    // const mockData = {
    //   user: {
    //     _id: uuidv7(),
    //     name: 'test',
    //     email: 'test@test.com',
    //     password: 'password',
    //   },
    // };

    beforeEach(async () => {
      // clean up
      // create some users
    });

    afterEach(async () => {
      // clean up
    });

    it('(POST) /v1/user', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: 'test',
          email: 'test@test.com',
          password: 'password',
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBeDefined();
      expect(response.body.result).toBeDefined();

      // body values

      expect(response.body.operation).toEqual('createOne.user');

      // expect(response.body.result.name).toEqual(mockData.user.name);
      // expect(response.body.result.email).toEqual(mockData.user.email);
      // expect(response.body.result.password).toBeUndefined();
    });
  });
});
