import { BadRequestException, INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from '../../util/app.module';

describe('UserController (e2e)', () => {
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
    // await App.clearDatabase();

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('POST /v1/user', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
      userDuplicate: {
        name: 'duplicate',
        email: 'duplicate@test.com',
        password: 'password',
      },
    };

    afterEach(async () => {
      // clean up between tests
      // await App.clearDatabase();
    });

    it('(success) valid values', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.user.name,
          email: mockData.user.email,
          password: mockData.user.password,
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('user.createOne');

      expect(response.body.result.name).toBe(mockData.user.name);
      expect(response.body.result.email).toBe(mockData.user.email);

      expect(response.body.result.password).toBeUndefined();

      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();
    });

    it('(error) invalid email', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.user.name,
          email: 'testtest.com',
          password: mockData.user.password,
        })
        .expect(400);

      // api unique values

      expect(response.body.message).toStrictEqual(['email must be an email']);
    });

    it('(error) invalid password', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.user.name,
          email: mockData.user.email,
          password: '123',
        })
        .expect(400);

      // api unique values

      expect(response.body.message).toStrictEqual([
        'password must be longer than or equal to 8 characters',
      ]);
    });

    it('(error) email already exists', async () => {
      // create a duplicate user to test unique indexes
      const user = REPOSITORIES.user.create(mockData.userDuplicate);
      await REPOSITORIES.user.save(user);

      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.userDuplicate.name,
          email: mockData.userDuplicate.email,
          password: mockData.userDuplicate.password,
        })
        .expect(409);

      // api unique values

      expect(response.body.message).toStrictEqual(
        "User with email 'duplicate@test.com' already exists",
      );
    });
  });
});
