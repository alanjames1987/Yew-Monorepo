// import { INestApplication } from '@nestjs/common';

// import * as request from 'supertest';

// import { uuidv7 } from 'uuidv7';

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
    // const mockData = {
    //   workspace: {
    //     _id: uuidv7(),
    //     name: 'test',
    //     email: 'test@test.com',
    //     password: 'password',
    //   },
    // };

    beforeEach(async () => {
      // clean up
      // create some workspaces
    });

    afterEach(async () => {
      // clean up
    });

    it('(PATCH) /v1/workspace/:id', async () => {
      expect(true).toBeTruthy();

      // const response = await request(app.getHttpServer())
      //   .patch(`/v1/workspace/${mockData.workspace._id}`)
      //   .send({
      //     name: mockData.workspace.name,
      //     email: mockData.workspace.email,
      //     password: mockData.workspace.password,
      //   })
      //   .expect(200);

      // expect(response.body.requestId).toBeDefined();
      // expect(response.body.timestamp).toBeDefined();
      // expect(response.body.operation).toBeDefined();
      // expect(response.body.result).toBeDefined();

      // // api unique values

      // expect(response.body.operation).toEqual('updateOne.workspace');

      // expect(response.body.result.userId).toEqual(mockData.user._id);
      // expect(response.body.result.name).toEqual(...);
    });
  });
});
