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
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      workspace: {
        name: 'test',
      },
      workspaceUpdate: {
        name: 'test updated',
      },
    };

    let user;
    let cookie;

    beforeEach(async () => {
      // create a user
      user = await MODELS.user.create(mockData.user);

      // create a session
      const sess = await request(app.getHttpServer()).post('/v1/session').send({
        email: mockData.user.email,
        password: mockData.user.password,
      });

      cookie = sess.headers['set-cookie'];
    });

    afterEach(async () => {
      // clean up between tests
      await MODELS.user.deleteMany({});
      await MODELS.workspace.deleteMany({});
    });

    it('(success) valid values', async () => {
      // create a workspace for the user
      const workspace = await MODELS.workspace.create({
        userId: user._id,
        name: mockData.workspace.name,
      });

      const response = await request(app.getHttpServer())
        .patch(`/v1/workspace/${workspace._id}`)
        .set('Cookie', cookie)
        .send({
          name: mockData.workspaceUpdate.name,
        })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // // api unique values

      expect(response.body.operation).toBe('updateOne.workspace');

      expect(response.body.result.name).toBe(mockData.workspaceUpdate.name);

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });
  });
});
