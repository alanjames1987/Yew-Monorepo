import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserController (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let user;
  let cookie;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('DELETE /v1/user/:id', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;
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
      const recordAfterDelete = await options.REPOSITORIES.user.findOne({
        where: { id: user.id },
        withDeleted: true,
      });

      expect(recordAfterDelete.name).toBe(userMock.user.name);
      expect(recordAfterDelete.email).toBe(userMock.user.email);

      expect(recordAfterDelete.createdAt).toBeDefined();
      expect(recordAfterDelete.updatedAt).toBeDefined();

      expect(recordAfterDelete.deletedAt).toBeDefined();
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .delete(`/v1/user/${user.id}`)
        .expect(403);
    });

    it('(success) can delete another user - no roles/admin concept yet', async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      await request(app.getHttpServer())
        .delete(`/v1/user/${user2.id}`)
        .set('Cookie', cookie)
        .expect(204);

      const record = await options.REPOSITORIES.user.findOne({
        where: { id: user2.id },
        withDeleted: true,
      });
      expect(record).not.toBeNull();
      expect(record.deletedAt).toBeDefined();
      expect(record.deletedAt).not.toBeNull();
    });
  });
});
