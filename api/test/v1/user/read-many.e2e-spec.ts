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

  describe('GET /v1/user', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      user2: {
        name: 'test2',
        email: 'test2@test.com',
        password: 'password',
      },
    };

    afterEach(async () => {
      // clean up between tests
      await MODELS.user.deleteMany({});
    });

    it('(success) no filters', async () => {
      // create some users
      await MODELS.user.create(mockData.user);
      await MODELS.user.create(mockData.user2);

      const response = await request(app.getHttpServer())
        .get('/v1/user')
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toEqual('readMany.user');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
      });

      expect(response.body.total).toBe(2);

      // record 0

      expect(response.body.results[0].name).toBe(mockData.user.name);
      expect(response.body.results[0].email).toBe(mockData.user.email);

      expect(response.body.results[0].password).toBeUndefined();

      expect(response.body.results[0].lastActiveAt).toBe(null);

      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      // record 1

      expect(response.body.results[1].name).toBe(mockData.user2.name);
      expect(response.body.results[1].email).toBe(mockData.user2.email);

      expect(response.body.results[1].password).toBeUndefined();

      expect(response.body.results[1].lastActiveAt).toBe(null);

      expect(response.body.results[1].createdAt).toBeDefined();
      expect(response.body.results[1].updatedAt).toBeDefined();
    });

    it('(success) filter by inEmails', async () => {
      // create some users
      await MODELS.user.create(mockData.user);
      await MODELS.user.create(mockData.user2);

      const response = await request(app.getHttpServer())
        .get('/v1/user')
        .query({
          'inEmails[]': mockData.user.email,
        })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toEqual('readMany.user');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
        inEmails: [mockData.user.email],
      });

      expect(response.body.total).toBe(1);

      // record 0

      expect(response.body.results[0].name).toBe(mockData.user.name);
      expect(response.body.results[0].email).toBe(mockData.user.email);

      expect(response.body.results[0].password).toBeUndefined();

      expect(response.body.results[0].lastActiveAt).toBe(null);

      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();
    });

    it('(success) filter by ninEmails', async () => {
      // create some users
      await MODELS.user.create(mockData.user);
      await MODELS.user.create(mockData.user2);

      const response = await request(app.getHttpServer())
        .get('/v1/user')
        .query({
          'ninEmails[]': mockData.user2.email,
        })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toEqual('readMany.user');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
        ninEmails: [mockData.user2.email],
      });

      expect(response.body.total).toBe(1);

      // record 0

      expect(response.body.results[0].name).toBe(mockData.user.name);
      expect(response.body.results[0].email).toBe(mockData.user.email);

      expect(response.body.results[0].password).toBeUndefined();

      expect(response.body.results[0].lastActiveAt).toBe(null);

      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();
    });
  });
});
