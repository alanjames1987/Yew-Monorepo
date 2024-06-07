import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('SessionController (e2e)', () => {
  let app: INestApplication;
  let MODELS: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    MODELS = options.MODELS;

    // clean up from any previous tests
    await MODELS.user.deleteMany({});
    await MODELS.session.deleteMany({});
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await MODELS.user.deleteMany({});
    await MODELS.session.deleteMany({});

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('DELETE /v1/user/:id', () => {
    // TODO: move this to a central place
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
      await MODELS.session.deleteMany({});
    });

    it.skip('(success)', async () => {
      // create a user
      const user = await MODELS.user.create(mockData.user);

      // create a session for the user
      const session = await MODELS.session.create({
        userId: user._id,
      });

      const response = await request(app.getHttpServer())
        .delete(`/v1/session/${session._id}`)
        .expect(204);

      expect(response.body).toBeDefined();

      // supertest interprets an empty body as an empty object
      expect(response.body).toStrictEqual({});

      // check that the record was deleted
      const recordAfterDelete = await MODELS.session.findOneDeleted(
        session._id,
      );

      expect(recordAfterDelete.userId.toString()).toBe(user._id.toString());

      expect(recordAfterDelete.createdAt).toBeDefined();
      expect(recordAfterDelete.updatedAt).toBeDefined();

      expect(recordAfterDelete.deleted).toBe(true);
      expect(recordAfterDelete.deletedAt).toBeDefined();
    });
  });
});
