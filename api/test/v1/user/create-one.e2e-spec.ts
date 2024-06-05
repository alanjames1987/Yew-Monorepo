import { INestApplication } from '@nestjs/common';

import * as request from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from '../../util/app.module';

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
    await app.close();

    // clean up
    await MODELS.user.deleteMany({});
  });

  describe('POST /v1/user', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      userDuplicate: {
        name: 'duplicate',
        email: 'duplicate@test.com',
        password: 'password',
      },
    };

    afterEach(async () => {
      // clean up
      await MODELS.user.deleteMany({});
    });

    it('(POST) /v1/user', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.user.name,
          email: mockData.user.email,
          password: mockData.user.password,
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBeDefined();
      expect(response.body.result).toBeDefined();

      // body values

      expect(response.body.operation).toEqual('createOne.user');

      expect(response.body.result.name).toEqual(mockData.user.name);
      expect(response.body.result.email).toEqual(mockData.user.email);
      // expect(response.body.result.password).toBeUndefined();
    });

    it.skip('(POST) /v1/user (duplicate)', async () => {
      // create a duplicate user to test unique indexes
      await MODELS.user.create(mockData.userDuplicate);

      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.userDuplicate.name,
          email: mockData.userDuplicate.email,
          password: mockData.userDuplicate.password,
        })
        .expect(400);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBeDefined();
      expect(response.body.result).toBeDefined();

      // body values

      expect(response.body.operation).toEqual('createOne.user');

      expect(response.body.result.name).toEqual(mockData.userDuplicate.name);
      expect(response.body.result.email).toEqual(mockData.userDuplicate.email);
      // expect(response.body.result.password).toBeUndefined();
    });
  });
});
