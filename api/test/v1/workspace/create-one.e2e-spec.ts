import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('WorkspaceController (e2e)', () => {
  let app: INestApplication;
  let MODELS: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    MODELS = options.MODELS;

    // clean up from any previous tests
    await MODELS.user.deleteMany({});
    await MODELS.workspace.deleteMany({});
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await MODELS.user.deleteMany({});
    await MODELS.workspace.deleteMany({});

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('POST /v1/workspace', () => {
    // TODO: move this to a central place
    let mockData = {
      user: {
        _id: null,
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      workspace: {
        name: 'test',
      },
    };

    let cookies = '';

    beforeEach(async () => {
      // create a user
      const record = await new MODELS.user(mockData.user)
      console.log(record);

      // create a session
      const sess = await request(app.getHttpServer()).post('/v1/session').send({
        email: mockData.user.email,
        password: mockData.user.password,
      });

      cookies = sess.headers['set-cookie'];
    });

    afterEach(async () => {
      // clean up between tests
      await MODELS.user.deleteMany({});
      await MODELS.workspace.deleteMany({});
    });

    it('(success) valid values', async () => {

      console.log(mockData.user._id);

      const response = await request(app.getHttpServer())
        .post('/v1/workspace')
        .set('Cookie', cookies)
        .send({
          name: mockData.workspace.name,
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // // api unique values
      expect(response.body.operation).toEqual('createOne.workspace');

      expect(response.body.result.name).toBe(mockData.workspace.name);

      expect(response.body.result.userId).toEqual(mockData.user._id);

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });
  });
});
