import { INestApplication } from '@nestjs/common';

import { Types } from 'mongoose';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from '../../util/app.module';

describe('UserSessionController (e2e)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;

    // clean up from any previous tests
    await App.clearDatabase();
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await App.clearDatabase();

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
      user = await REPOSITORIES.user.save(
        REPOSITORIES.user.create(mockData.user),
      );

      // create a session
      const sess = await request(app.getHttpServer())
        .post('/v1/user-session')
        .send({
          email: mockData.user.email,
          password: mockData.user.password,
        });

      cookie = sess.headers['set-cookie'][0];

      session = sess.body.result;
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success)', async () => {
      const response = await request(app.getHttpServer())
        .delete(`/v1/user-session/${session.sessionId}`)
        .set('Cookie', cookie)
        .expect(204);

      expect(response.body).toBeDefined();

      // supertest interprets an empty body as an empty object
      expect(response.body).toStrictEqual({});

      // check that the record was deleted
      // const recordAfterDelete = await REPOSITORIES.session.findOneDeleted(
      //   Types.ObjectId.createFromHexString(session.sessionId),
      // );

      // expect(recordAfterDelete.userId.toString()).toBe(user.id.toString());

      // expect(recordAfterDelete.createdAt).toBeDefined();
      // expect(recordAfterDelete.updatedAt).toBeDefined();

      // expect(recordAfterDelete.deleted).toBe(true);
      // expect(recordAfterDelete.deletedAt).toBeDefined();
    });
  });
});
