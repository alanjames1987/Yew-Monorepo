import { INestApplication } from '@nestjs/common';

import { Types } from 'mongoose';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe.skip('SessionController (e2e)', () => {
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

    let user;
    let cookie;
    let session;

    beforeEach(async () => {
      // create a user
      user = await MODELS.user.create(mockData.user);

      await request(app.getHttpServer()).get(`/v1/user/${user._id}`);

      // create a session
      const sess = await request(app.getHttpServer()).post('/v1/session').send({
        email: mockData.user.email,
        password: mockData.user.password,
      });

      cookie = sess.headers['set-cookie'];

      session = sess.body.result;
    });

    afterEach(async () => {
      // clean up between tests
      await MODELS.user.deleteMany({});
      await MODELS.session.deleteMany({});
    });

    it('(success)', async () => {
      const response = await request(app.getHttpServer())
        .delete(`/v1/session/${session._id}`)
        .set('Cookie', cookie)
        .expect(204);

      expect(response.body).toBeDefined();

      // supertest interprets an empty body as an empty object
      expect(response.body).toStrictEqual({});

      // check that the record was deleted
      const recordAfterDelete = await MODELS.session.findOneDeleted(
        Types.ObjectId.createFromHexString(session._id),
      );

      expect(recordAfterDelete.userId.toString()).toBe(user._id.toString());

      expect(recordAfterDelete.createdAt).toBeDefined();
      expect(recordAfterDelete.updatedAt).toBeDefined();

      expect(recordAfterDelete.deleted).toBe(true);
      expect(recordAfterDelete.deletedAt).toBeDefined();
    });
  });
});
