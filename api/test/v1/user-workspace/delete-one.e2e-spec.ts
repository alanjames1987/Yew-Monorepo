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

  describe('DELETE /v1/user-workspace', () => {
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

    it.skip('(DELETE) /v1/user-workspace/:id', async () => {
      expect(true).toBeTruthy();
      // const response = await request(app.getHttpServer())
      //   .delete(`/v1/user-workspace/${mockData.user._id}`)
      //   .expect(204);

      // expect(response.body).toBeDefined();

      // // supertest interprets an empty body as an empty object
      // expect(response.body).toStrictEqual({});
    });
  });
});
