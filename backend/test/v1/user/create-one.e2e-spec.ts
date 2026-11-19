import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let REPOSITORIES: any = {};
  // Creating a user requires a logged-in user (Trello 5QC2s7Lu).
  let cookie: string;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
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

    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user2,
      });
      cookie = values.cookie;
    });

    afterEach(async () => {
      await App.clearDatabase();
    });

    it('(error) throws 403 when not authenticated, and creates nothing', async () => {
      await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: mockData.user.name,
          email: mockData.user.email,
          password: mockData.user.password,
        })
        .expect(403);

      const created = await REPOSITORIES.user.findOne({
        where: { email: mockData.user.email },
        withDeleted: true,
      });
      expect(created).toBeNull();
    });

    it('(success) valid values', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .set('Cookie', cookie)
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

      expect(response.body.result.id).toBeDefined();
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.name).toBe(mockData.user.name);
      expect(response.body.result.email).toBe(mockData.user.email);
      expect(response.body.result.password).toBeUndefined();
    });

    it('(error) invalid email', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .set('Cookie', cookie)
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
        .set('Cookie', cookie)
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
        .set('Cookie', cookie)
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
