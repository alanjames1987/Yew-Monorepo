// import { INestApplication } from '@nestjs/common';

// import * as request from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('WorkspaceController (e2e)', () => {
  // let app: INestApplication;
  // let MODELS: any = {};

  beforeAll(async () => {
    // const options = await App.init();
    // app = options.app;
    // MODELS = options.MODELS;
  });

  afterAll(async () => {
    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('POST /v1/workspace', () => {
    // const mockData = {};

    beforeEach(async () => {
      // clean up
      // create some workspaces
    });

    afterEach(async () => {
      // clean up
    });

    it('(POST) /v1/workspace', async () => {
      expect(true).toBeTruthy();
      // const response = await request(app.getHttpServer())
      //   .post('/v1/workspace')
      //   .send({
      //     name: 'test',
      //     email: 'test@test.com',
      //     password: 'password',
      //   })
      //   .expect(201);

      // expect(response.body.requestId).toBeDefined();
      // expect(response.body.timestamp).toBeDefined();
      // expect(response.body.operation).toBeDefined();
      // expect(response.body.result).toBeDefined();

      // // api unique values

      // expect(response.body.operation).toEqual('createOne.workspace');

      // expect(response.body.result.userId).toEqual(mockData.user._id);
      // expect(response.body.result.name).toEqual(...);
    });
  });
});
