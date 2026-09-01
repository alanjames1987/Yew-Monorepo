import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let cookie;
  let user;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('DELETE /v1/user-integration/:id', () => {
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

    it('pass', () => {
      expect(true).toBe(true);
    });

    it('(success) should soft-delete a user integration', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationId: 'hello-world',
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      await request(app.getHttpServer())
        .delete(`/v1/user-integration/${userIntegration.id}`)
        .set('Cookie', cookie)
        .expect(204);

      // validate the record was soft deleted
      const record = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: userIntegration.id },
      });

      expect(record).toBeNull();

      const recordWithDeleted =
        await options.REPOSITORIES.userIntegration.findOne({
          where: { id: userIntegration.id },
          withDeleted: true,
        });

      expect(recordWithDeleted).not.toBeNull();

      expect(recordWithDeleted.deletedAt).toBeInstanceOf(Date);
    });

    it('(error) should return 404 for a non-existent user integration', async () => {
      await request(app.getHttpServer())
        .delete(`/v1/user-integration/00000000-0000-0000-0000-000000000000`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .delete(`/v1/user-integration/00000000-0000-0000-0000-000000000000`)
        .expect(403);
    });

    it("(error) should return 404 when trying to delete another user's integration", async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const otherIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationId: 'hello-world',
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      await request(app.getHttpServer())
        .delete(`/v1/user-integration/${otherIntegration.id}`)
        .set('Cookie', cookie)
        .expect(404);

      const record = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: otherIntegration.id },
      });
      expect(record).not.toBeNull();
    });
  });
});
