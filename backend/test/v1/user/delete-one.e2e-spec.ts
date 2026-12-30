import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

import { OpenSearchContentService } from '../../../src/v1/user-integration-content/opensearch-content.service';
import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';

describe('UserController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let user;
  let cookie;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;

    // OpenSearch isn't available in this e2e environment - see
    // ftp-reconciliation.e2e-spec.ts's comment. The cascade exercised
    // below (user -> user-integration -> content) ends up calling these,
    // so they're stubbed the same way rather than left to hit a real
    // cluster.
    jest
      .spyOn(app.get(OpenSearchContentService), 'deleteOne')
      .mockResolvedValue(undefined);
    jest
      .spyOn(app.get(EmbeddingOpenSearchService), 'deleteChunksByContentIds')
      .mockResolvedValue(undefined);

    await App.clearDatabase();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await App.clearDatabase();
    await App.close();
  });

  describe('DELETE /v1/user/:id', () => {
    beforeEach(async () => {
      // The first account owns the default organization, and an owner
      // can't delete their account (Trello KN5RHk0D), so the account these
      // tests delete is the second one
      await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create({
          name: 'Owner',
          email: 'owner@test.com',
          password: 'password',
        }),
      );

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

    it("(success) cascades to soft-delete the user's active user-integrations (and their content)", async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const content = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: { title: 't', body: 'b', source: '', metadata: {} },
          searchableText: 't',
          externalId: 'ext-1',
        }),
      );

      await request(app.getHttpServer())
        .delete(`/v1/user/${user.id}`)
        .set('Cookie', cookie)
        .expect(204);

      const integrationAfterDelete =
        await options.REPOSITORIES.userIntegration.findOne({
          where: { id: userIntegration.id },
          withDeleted: true,
        });
      expect(integrationAfterDelete).not.toBeNull();
      expect(integrationAfterDelete.deletedAt).toBeInstanceOf(Date);

      const contentAfterDelete =
        await options.REPOSITORIES.userIntegrationContent.findOne({
          where: { id: content.id },
          withDeleted: true,
        });
      expect(contentAfterDelete).not.toBeNull();
      expect(contentAfterDelete.deletedAt).toBeInstanceOf(Date);
    });

    it('(error) throws 409 for an account that owns an organization, and deletes nothing', async () => {
      const organization = await request(app.getHttpServer())
        .post('/v1/organization')
        .set('Cookie', cookie)
        .send({ name: 'Acme' })
        .expect(201);
      expect(organization.body.result.ownerUserId).toBe(user.id);

      // In two organizations now, so the request names one
      const response = await request(app.getHttpServer())
        .delete(
          `/v1/user/${user.id}?organizationId=${organization.body.result.id}`,
        )
        .set('Cookie', cookie)
        .expect(409);
      expect(response.body.code).toBe('ORGANIZATION_OWNER');

      const record = await options.REPOSITORIES.user.findOne({
        where: { id: user.id },
        withDeleted: true,
      });
      expect(record.deletedAt).toBeNull();
    });

    it("(error) throws 403 deleting another user's account, and deletes nothing", async () => {
      // No admin role yet (V2 permissions), so you can only delete your own
      // account - previously any user could delete any other (Trello
      // 5QC2s7Lu).
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      await request(app.getHttpServer())
        .delete(`/v1/user/${user2.id}`)
        .set('Cookie', cookie)
        .expect(403);

      const record = await options.REPOSITORIES.user.findOne({
        where: { id: user2.id },
        withDeleted: true,
      });
      expect(record).not.toBeNull();
      expect(record.deletedAt).toBeNull();
    });
  });
});
