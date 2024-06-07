// import { INestApplication } from '@nestjs/common';

// import { default as request } from 'supertest';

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

  describe('POST /v1/user-workspace', () => {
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

    it.skip('(POST) /v1/user-workspace', async () => {
      expect(true).toBeTruthy();

      // const response = await request(app.getHttpServer())
      //   .post('/v1/user-workspace')
      //   .send({
      //     name: 'test',
      //   })
      //   .expect(201);

      // expect(response.body.requestId).toBeDefined();
      // expect(response.body.timestamp).toBeDefined();
      // expect(response.body.operation).toBeDefined();
      // expect(response.body.result).toBeDefined();

      // // api unique values

      // expect(response.body.operation).toEqual('createOne.userWorkspace');

      // expect(response.body.result.userFromId).toEqual(mockData.....);
      // expect(response.body.result.userToId).toEqual(mockData.....);
      // expect(response.body.result.workspaceId).toEqual(mockData.....);
      // expect(response.body.result.name).toEqual(mockData.user.name);
    });
  });
});
