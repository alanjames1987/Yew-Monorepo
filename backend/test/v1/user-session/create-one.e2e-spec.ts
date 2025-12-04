import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

describe('UserSessionController (POST)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;

    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('POST /v1/user-session', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      user2: {
        name: 'test',
        email: 'test2@test.com',
        password: 'password',
      },
    };

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success)', async () => {
      // create a user
      const user = await REPOSITORIES.user.save(
        REPOSITORIES.user.create(mockData.user),
      );

      // create a second user to test the correct user is logged in
      await REPOSITORIES.user.save(REPOSITORIES.user.create(mockData.user2));

      const response = await request(app.getHttpServer())
        .post('/v1/user-session')
        .send({
          email: mockData.user.email,
          password: mockData.user.password,
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userSession.createOne');

      expect(response.body.result.userId).toBe(user.id.toString());

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });
  });
});
