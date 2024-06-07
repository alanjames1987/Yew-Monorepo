// import { INestApplication } from '@nestjs/common';

// import { default as request } from 'supertest';

// import { uuidv7 } from 'uuidv7';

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

    it.skip('(PATCH) /v1/user-workspace/:id', async () => {
      expect(true).toBeTruthy();
      // const response = await request(app.getHttpServer())
      //   .patch(`/v1/user-workspace/${mockData.user._id}`)
      //   .send({
      //     name: mockData.user.name,
      //     email: mockData.user.email,
      //     password: mockData.user.password,
      //   })
      //   .expect(200);

      // expect(response.body.requestId).toBeDefined();
      // expect(response.body.timestamp).toBeDefined();
      // expect(response.body.operation).toBeDefined();
      // expect(response.body.result).toBeDefined();

      // // api unique values

      // expect(response.body.operation).toEqual('updateOne.userWorkspace');

      // expect(response.body.result.userId).toEqual(mockData.user._id);
      // expect(response.body.result.name).toEqual(mockData.user.name);
    });
  });
});
