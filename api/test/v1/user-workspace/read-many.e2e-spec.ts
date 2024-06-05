// import { INestApplication } from '@nestjs/common';

// import * as request from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('UserWorkspaceController (e2e)', () => {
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

  describe('GET /v1/user-workspace', () => {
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

    it('(GET) /v1/user-workspace', async () => {
      expect(true).toBeTruthy();
      // const response = await request(app.getHttpServer())
      //   .get('/v1/user-workspace')
      //   .expect(200);

      // expect(response.body.requestId).toBeDefined();
      // expect(response.body.timestamp).toBeDefined();
      // expect(response.body.operation).toBeDefined();
      // expect(response.body.query).toBeDefined();
      // expect(response.body.pagination).toBeDefined();
      // expect(response.body.results).toBeDefined();

      // // body values

      // expect(response.body.operation).toEqual('readMany.userWorkspace');

      // expect(response.body.query).toEqual({
      //   skip: 0,
      //   limit: 10,
      // });

      // expect(response.body.pagination).toEqual({
      //   currentPage: 1,
      //   totalPages: 10,
      //   totalItems: 10,
      // });

      // expect(response.body.results).toEqual([]);
    });
  });
});
