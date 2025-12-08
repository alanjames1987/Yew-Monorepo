import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

describe('UserController (e2e)', () => {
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
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success) valid values', async () => {
      const response = await request(app.getHttpServer())
        .delete(`/v1/user/${user.id}`)
        .set('Cookie', cookie)
        .expect(204);

      expect(response.body).toBeDefined();

      // supertest interprets an empty body as an empty object
      expect(response.body).toStrictEqual({});

      // check that the record was soft deleted
      // TypeORM soft delete sets deletedAt timestamp
      const recordAfterDelete = await REPOSITORIES.user.findOne({
        where: { id: user.id },
        withDeleted: true,
      });

      expect(recordAfterDelete.name).toBe(mockData.user.name);
      expect(recordAfterDelete.email).toBe(mockData.user.email);

      expect(recordAfterDelete.createdAt).toBeDefined();
      expect(recordAfterDelete.updatedAt).toBeDefined();

      expect(recordAfterDelete.deletedAt).toBeDefined();
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .delete(`/v1/user/${user.id}`)
        .expect(403);
    });
  });
});
