import { INestApplication } from '@nestjs/common';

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

  describe('GET /v1/session', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      user2: {
        name: 'test2',
        email: 'test2@test.com',
        password: 'password',
      },
      user3: {
        name: 'test3',
        email: 'test3@test.com',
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

    it('(success) no filters', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/session')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('readMany.session');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
      });

      expect(response.body.total).toBe(1);

      // record 0

      expect(response.body.results[0].userId).toBe(user._id.toString());

      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();
    });

    it('(success) filter by inUserIds', async () => {
      // create additional users
      const user2 = await MODELS.user.create(mockData.user2);
      const user3 = await MODELS.user.create(mockData.user3);

      // create a session for the additional users
      await MODELS.session.create({
        userId: user2._id,
      });

      await MODELS.session.create({
        userId: user3._id,
      });

      // use the first user to get all sessions
      const response = await request(app.getHttpServer())
        .get('/v1/session')
        .set('Cookie', cookie)
        .query({
          'inUserIds[]': user2._id.toString(),
        })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('readMany.session');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
        inUserIds: [user2._id.toString()],
      });

      expect(response.body.total).toBe(1);

      // record 0

      expect(response.body.results[0].userId).toBe(user2._id.toString());

      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();
    });

    it('(success) filter by ninUserIds', async () => {
      // create additional users
      const user2 = await MODELS.user.create(mockData.user2);
      const user3 = await MODELS.user.create(mockData.user3);

      // create a session for the additional users
      await MODELS.session.create({
        userId: user2._id,
      });

      await MODELS.session.create({
        userId: user3._id,
      });

      // use the first user to get all sessions
      const response = await request(app.getHttpServer())
        .get('/v1/session')
        .set('Cookie', cookie)
        .query({
          'ninUserIds[]': user2._id.toString(),
        })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('readMany.session');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
        ninUserIds: [user2._id.toString()],
      });

      expect(response.body.total).toBe(2);

      // record 0

      expect(response.body.results[0].userId).toBe(user._id.toString());

      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      // record 1

      expect(response.body.results[1].userId).toBe(user3._id.toString());

      expect(response.body.results[1].createdAt).toBeDefined();
      expect(response.body.results[1].updatedAt).toBeDefined();
    });
  });
});
