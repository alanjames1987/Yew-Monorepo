import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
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

  describe('POST /v1/user/:id', () => {
    const mockData = {
      userUpdate: {
        name: 'test updated',
        email: 'test-updated@test.com',
        password: 'password-updated',
      },
    };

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
        .patch(`/v1/user/${user.id}`)
        .set('Cookie', cookie)
        .send({ name: mockData.userUpdate.name })
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBeDefined();
      expect(response.body.result).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('user.updateOne');

      expect(response.body.result.id).toBe(user.id);
      expect(response.body.result.createdAt).toBeDefined();
      expect(response.body.result.updatedAt).toBeDefined();

      expect(response.body.result.name).toBe(mockData.userUpdate.name);
      expect(response.body.result.email).toBe(userMock.user.email);
      expect(response.body.result.password).toBeUndefined();
    });

    it('(error) throws 400 naming a field that cannot be updated (cVrifxC4)', async () => {
      // Only name is updatable. email/password used to be silently dropped;
      // now an undeclared field is a 400 that says which one.
      const response = await request(app.getHttpServer())
        .patch(`/v1/user/${user.id}`)
        .set('Cookie', cookie)
        .send({ name: 'test', email: 'other@test.com' })
        .expect(400);
      expect(JSON.stringify(response.body)).toContain(
        'property email should not exist',
      );
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .patch(`/v1/user/${user.id}`)
        .send({
          name: 'test',
          email: 'test@test.com',
          password: 'password',
        })
        .expect(403);
    });

    it("(error) throws 403 updating another user's account, and changes nothing", async () => {
      // No admin role yet (V2 permissions), so you can only update your own
      // account - previously any user could rename any other (Trello
      // eS1nINEN).
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      await request(app.getHttpServer())
        .patch(`/v1/user/${user2.id}`)
        .set('Cookie', cookie)
        .send({ name: 'updated by another user' })
        .expect(403);

      const record = await options.REPOSITORIES.user.findOne({
        where: { id: user2.id },
      });
      expect(record.name).toBe(userMock.user2.name);
    });
  });
});
