import { INestApplication } from '@nestjs/common';
import { shareWithMain } from '../../util/as-member';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie;
  let user;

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
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('GET /v1/user-integration', () => {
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

    it('(success) no filters', async () => {
      await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      const response = await request(app.getHttpServer())
        .get('/v1/user-integration')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('userIntegration.readMany');

      expect(response.body.pagination.total).toBe(1);

      expect(response.body.results[0].id).toBeDefined();
      expect(response.body.results[0].createdAt).toBeDefined();
      expect(response.body.results[0].updatedAt).toBeDefined();

      expect(response.body.results[0].userId).toBe(user.id);
      expect(response.body.results[0].integrationDomain).toBe('hello-world');
      expect(response.body.results[0].credentials).toEqual({});
      expect(response.body.results[0].config).toBeDefined();
      expect(response.body.results[0].lastSyncAt).toBeDefined();
      expect(response.body.results[0].nextSyncAt).toBeDefined();
      expect(response.body.results[0].syncState).toBeDefined();
      expect(response.body.results[0].syncStatus).toBeDefined();
      expect(response.body.results[0].pollIntervalMinutes).toBeDefined();

      // Only manifest-declared credential fields are returned (m63qIzLZ).
      expect(response.body.results[0].credentials).toEqual({});
    });

    it("(success) includes other organization members' integrations", async () => {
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

      const response = await request(app.getHttpServer())
        .get('/v1/user-integration')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('userIntegration.readMany');
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].id).toBe(otherIntegration.id);
      expect(response.body.results[0].userId).toBe(user2.id);
    });

    it('(success) filters by inUserIds and ninUserIds', async () => {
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

      const mine = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          lastSyncAt: new Date(),
          nextSyncAt: new Date(),
        }),
      );

      // A single value arrives as a plain string, not an array
      const onlyMine = await request(app.getHttpServer())
        .get(`/v1/user-integration?inUserIds=${user.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(onlyMine.body.pagination.total).toBe(1);
      expect(onlyMine.body.results[0].id).toBe(mine.id);

      const notMine = await request(app.getHttpServer())
        .get(`/v1/user-integration?ninUserIds=${user.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(notMine.body.pagination.total).toBe(1);
      expect(notMine.body.results[0].id).toBe(otherIntegration.id);

      const both = await request(app.getHttpServer())
        .get(`/v1/user-integration?inUserIds=${user.id}&inUserIds=${user2.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(both.body.pagination.total).toBe(2);
    });

    describe('search and sort', () => {
      // hello-world's catalog name is "Hello World"
      async function seed(
        rows: { name: string | null; integrationDomain?: string }[],
      ): Promise<void> {
        for (const [index, row] of rows.entries()) {
          await options.REPOSITORIES.userIntegration.save(
            options.REPOSITORIES.userIntegration.create({
              userId: user.id,
              integrationDomain: row.integrationDomain ?? 'hello-world',
              name: row.name,
              createdAt: new Date(Date.UTC(2026, 0, 1 + index)),
            }),
          );
        }
      }

      async function names(query: string): Promise<(string | null)[]> {
        const response = await request(app.getHttpServer())
          .get(`/v1/user-integration?limit=100&${query}`)
          .set('Cookie', cookie)
          .expect(200);
        return response.body.results.map((result: { name: string | null }) => {
          return result.name;
        });
      }

      it('(success) sorts by the shown name, falling back to the catalog name', async () => {
        await seed([
          { name: 'banana' },
          { name: null },
          { name: 'Apple' },
          { name: 'zebra' },
        ]);

        // null shows as "Hello World", between banana and zebra
        expect(await names('sortKey=name&sortValue=asc')).toEqual([
          'Apple',
          'banana',
          null,
          'zebra',
        ]);
        expect(await names('sortKey=name&sortValue=desc')).toEqual([
          'zebra',
          null,
          'banana',
          'Apple',
        ]);
        // No sortValue means A to Z
        expect(await names('sortKey=name')).toEqual([
          'Apple',
          'banana',
          null,
          'zebra',
        ]);
      });

      it('(success) newest first by default, and createdAt ascending works', async () => {
        await seed([{ name: 'first' }, { name: 'second' }, { name: 'third' }]);

        expect(await names('')).toEqual(['third', 'second', 'first']);
        expect(await names('sortKey=createdAt&sortValue=asc')).toEqual([
          'first',
          'second',
          'third',
        ]);
      });

      it('(success) pages by name without repeating or skipping', async () => {
        await seed(
          Array.from({ length: 7 }, () => {
            return { name: 'Same Name' };
          }),
        );
        const ids: string[] = [];
        for (const skip of [0, 3, 6]) {
          const response = await request(app.getHttpServer())
            .get(
              `/v1/user-integration?sortKey=name&sortValue=asc&skip=${skip}&limit=3`,
            )
            .set('Cookie', cookie)
            .expect(200);
          ids.push(
            ...response.body.results.map((result: { id: string }) => {
              return result.id;
            }),
          );
        }
        expect(new Set(ids).size).toBe(7);
      });

      it('(success) q matches the name, the catalog name and the domain', async () => {
        await seed([
          { name: 'Work Inbox' },
          { name: 'Holiday Photos' },
          { name: null },
        ]);

        expect(await names('q=inbox&sortKey=name')).toEqual(['Work Inbox']);
        // Every row is hello-world, so its catalog name and domain match all
        expect(await names('q=hello%20wor&sortKey=name')).toEqual([
          null,
          'Holiday Photos',
          'Work Inbox',
        ]);
        expect(await names('q=HELLO-WORLD&sortKey=name')).toHaveLength(3);

        const response = await request(app.getHttpServer())
          .get('/v1/user-integration?q=inbox')
          .set('Cookie', cookie)
          .expect(200);
        expect(response.body.pagination.total).toBe(1);
      });

      it('(success) q treats % and _ as plain text', async () => {
        await seed([{ name: '100% done' }, { name: 'nothing' }]);

        expect(await names('q=%25')).toEqual(['100% done']);
        expect(await names('q=_')).toEqual([]);
      });

      it('(error) 400 for any other sortKey, so it never reaches SQL', async () => {
        for (const sortKey of [
          'no_such_column',
          'credentials',
          'name; DROP TABLE user_integration',
        ]) {
          await request(app.getHttpServer())
            .get(
              `/v1/user-integration?sortKey=${encodeURIComponent(sortKey)}&sortValue=asc`,
            )
            .set('Cookie', cookie)
            .expect(400);
        }
      });
    });

    it('(error) rejects the removed userId filter and non-uuid ids', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-integration?userId=${user.id}`)
        .set('Cookie', cookie)
        .expect(400);
      await request(app.getHttpServer())
        .get('/v1/user-integration?inUserIds=not-a-uuid')
        .set('Cookie', cookie)
        .expect(400);
    });

    it('(error) 403 for someone outside the organization', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration')
        .set('Cookie', await createOutsiderCookie())
        .expect(403);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration')
        .expect(403);
    });
  });
});
