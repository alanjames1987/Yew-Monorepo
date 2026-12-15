import { INestApplication } from '@nestjs/common';
import { shareWithMain } from '../../util/as-member';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

import { OpenSearchContentService } from '../../../src/v1/user-integration-content/opensearch-content.service';
import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';

describe('UserIntegrationController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie;
  let user;

  let deleteOneSpy: jest.SpyInstance;
  let deleteChunksByContentIdsSpy: jest.SpyInstance;

  // Someone outside the organization: removed from the default one
  async function createOutsiderCookie(): Promise<string> {
    const outsider = await createUserAndSessionCookie({
      options,
      user: { ...userMock.user2, email: 'outsider@test.com' },
    });
    await options.dataSource.query(
      'DELETE FROM organization_user WHERE user_id = $1',
      [outsider.user.id],
    );
    return outsider.cookie;
  }

  beforeAll(async () => {
    options = await App.init();
    app = options.app;

    // OpenSearch isn't available in this e2e environment - see
    // ftp-reconciliation.e2e-spec.ts's comment. Stubbed and asserted on
    // instead of hitting a real cluster.
    deleteOneSpy = jest
      .spyOn(app.get(OpenSearchContentService), 'deleteOne')
      .mockResolvedValue(undefined);
    deleteChunksByContentIdsSpy = jest
      .spyOn(app.get(EmbeddingOpenSearchService), 'deleteChunksByContentIds')
      .mockResolvedValue(undefined);

    await App.clearDatabase();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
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

      deleteOneSpy.mockClear();
      deleteChunksByContentIdsSpy.mockClear();
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('pass', () => {
      expect(true).toBe(true);
    });

    it('(success) soft-deletes a user integration', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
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

    it('(success) cascades the soft-delete to OpenSearch and embedding chunks for its content', async () => {
      const userIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const content1 = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: { title: 't1', body: 'b1', source: '', metadata: {} },
          searchableText: 't1',
          externalId: 'ext-1',
        }),
      );
      const content2 = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: { title: 't2', body: 'b2', source: '', metadata: {} },
          searchableText: 't2',
          externalId: 'ext-2',
        }),
      );

      await request(app.getHttpServer())
        .delete(`/v1/user-integration/${userIntegration.id}`)
        .set('Cookie', cookie)
        .expect(204);

      // Postgres: both content rows soft-deleted, not just the integration.
      const content1AfterDelete =
        await options.REPOSITORIES.userIntegrationContent.findOne({
          where: { id: content1.id },
          withDeleted: true,
        });
      const content2AfterDelete =
        await options.REPOSITORIES.userIntegrationContent.findOne({
          where: { id: content2.id },
          withDeleted: true,
        });
      expect(content1AfterDelete.deletedAt).toBeInstanceOf(Date);
      expect(content2AfterDelete.deletedAt).toBeInstanceOf(Date);

      // OpenSearch BM25 mirror: one hard-delete per content row, not just
      // the Postgres flag.
      expect(deleteOneSpy).toHaveBeenCalledWith(content1.id);
      expect(deleteOneSpy).toHaveBeenCalledWith(content2.id);

      // Embedding chunks: one batched call covering every content id from
      // this integration, across every embedding_config's index.
      expect(deleteChunksByContentIdsSpy).toHaveBeenCalledTimes(1);
      const [calledContentIds] = deleteChunksByContentIdsSpy.mock.calls[0];
      expect(calledContentIds.sort()).toEqual(
        [content1.id, content2.id].sort(),
      );
    });

    it('(error) returns 404 for a non-existent user integration', async () => {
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

    it('(error) deletes no integration but your own, even one shared with you', async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const otherIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );
      // Sharing gives the team read access only (Trello pdbQfza6)
      await shareWithMain(options.dataSource, otherIntegration.id);

      await request(app.getHttpServer())
        .delete(`/v1/user-integration/${otherIntegration.id}`)
        .set('Cookie', cookie)
        .expect(404);

      const record = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: otherIntegration.id },
      });
      expect(record).not.toBeNull();
    });

    it('(error) 403 for someone outside the organization', async () => {
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );

      const otherIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );
      await shareWithMain(options.dataSource, otherIntegration.id);

      await request(app.getHttpServer())
        .delete(`/v1/user-integration/${otherIntegration.id}`)
        .set('Cookie', await createOutsiderCookie())
        .expect(403);

      const record = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: otherIntegration.id },
      });
      expect(record).not.toBeNull();
    });
  });
});
