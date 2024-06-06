import { BadRequestException, INestApplication } from '@nestjs/common';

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
    // clean up
    // this must be done before the app is closed
    await MODELS.user.deleteMany({});

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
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
      // clean up between tests
      await MODELS.user.deleteMany({});
    });

    it('(success) valid values', async () => {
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

      // api unique values

      expect(response.body.operation).toEqual('createOne.user');

      expect(response.body.result.name).toEqual(mockData.user.name);
      expect(response.body.result.email).toEqual(mockData.user.email);

      expect(response.body.result.password).toBeUndefined();

      expect(response.body.result.lastActiveAt).toBe(null);

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });

    it('(error) invalid email', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.user.name,
          email: 'testtest.com',
          password: mockData.user.password,
        })
        .expect(400);

      // api unique values

      expect(response.body.message).toStrictEqual(['email must be an email']);
    });

    it('(error) invalid password', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.user.name,
          email: mockData.user.email,
          password: '123',
        })
        .expect(400);

      // api unique values

      expect(response.body.message).toStrictEqual([
        'password must be longer than or equal to 8 characters',
      ]);
    });

    it('(error) email already exists', async () => {
      // create a duplicate user to test unique indexes
      await MODELS.user.create(mockData.userDuplicate);

      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.userDuplicate.name,
          email: mockData.userDuplicate.email,
          password: mockData.userDuplicate.password,
        })
        .expect(409);

      // api unique values

      expect(response.body.status).toBe(400); // TODO: change this to 409

      expect(response.body.name).toBe(BadRequestException.name);
    });
  });
});
