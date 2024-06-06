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
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await MODELS.user.deleteMany({});

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('DELETE /v1/user/:id', () => {
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
    };

    afterEach(async () => {
      // clean up between tests
      await MODELS.user.deleteMany({});
    });

    it('(success)', async () => {
      // create a user
      const user = await MODELS.user.create(mockData.user);

      const response = await request(app.getHttpServer())
        .delete(`/v1/user/${user._id}`)
        .expect(204);

      expect(response.body).toBeDefined();

      // supertest interprets an empty body as an empty object
      expect(response.body).toStrictEqual({});

      // check that the user was deleted
      const userAfterDelete = await MODELS.user.findOneDeleted(user._id);

      expect(userAfterDelete.name).toEqual(mockData.user.name);
      expect(userAfterDelete.email).toEqual(mockData.user.email);

      // this should be defined because it came from the database
      expect(userAfterDelete.password).toBeDefined;

      expect(userAfterDelete.lastActiveAt).toBe(null);

      expect(userAfterDelete.createdAt).toBeDefined();
      expect(userAfterDelete.updatedAt).toBeDefined();

      expect(userAfterDelete.deleted).toBe(true);
      expect(userAfterDelete.deletedAt).toBeDefined();
    });
  });
});
