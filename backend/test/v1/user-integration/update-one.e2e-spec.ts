import { INestApplication } from '@nestjs/common';
import { shareWithMain } from '../../util/as-member';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('UserIntegrationController updateOne (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let user: any;
  let userIntegrationId: string;

  const mockData = {
    integration: {
      integrationDomain: 'gmail',
      credentials: { token: 'fake-token' },
    },
  };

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

  describe('PATCH /v1/user-integration/:id', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;

      const createResponse = await request(app.getHttpServer())
        .post('/v1/user-integration')
        .set('Cookie', cookie)
        .send({
          integrationDomain: mockData.integration.integrationDomain,
          credentials: mockData.integration.credentials,
        })
        .expect(201);

      userIntegrationId = createResponse.body.result.id;
    });

    afterEach(async () => {
      await App.clearDatabase();
    });

    it('(success) updates pollIntervalMinutes', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/user-integration/${userIntegrationId}`)
        .set('Cookie', cookie)
        .send({ pollIntervalMinutes: 30 })
        .expect(200);

      expect(response.body.operation).toBe('userIntegration.updateOne');
      expect(response.body.result.id).toBe(userIntegrationId);
      expect(response.body.result.pollIntervalMinutes).toBe(30);

      // Only manifest-declared credential fields are returned (m63qIzLZ) -
      // gmail declares none, so its stored token never comes back.
      expect(response.body.result.credentials).toEqual({});
      expect(JSON.stringify(response.body)).not.toContain('fake-token');
    });

    it('(success) a redacted field omitted from PATCH keeps its stored secret (m63qIzLZ)', async () => {
      const saved = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          credentials: { username: 'alan', api_key: 'super-secret' },
        }),
      );

      const response = await request(app.getHttpServer())
        .patch(`/v1/user-integration/${saved.id}`)
        .set('Cookie', cookie)
        .send({ credentials: { username: 'alan2' } })
        .expect(200);

      expect(response.body.result.credentials).toEqual({ username: 'alan2' });
      expect(response.body.result.redacted).toEqual(['api_key']);
      expect(JSON.stringify(response.body)).not.toContain('super-secret');
      const stored = await options.REPOSITORIES.userIntegration.findOneOrFail({
        where: { id: saved.id },
      });
      expect(stored.credentials.api_key).toBe('super-secret');
      expect(stored.credentials.username).toBe('alan2');
    });

    it('(success) a blank setting clears it, but a blank secret or undeclared key is kept (N5MRSLID)', async () => {
      const saved = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          credentials: {
            username: 'alan',
            api_key: 'super-secret',
            accessToken: 'oauth-token',
          },
        }),
      );

      const response = await request(app.getHttpServer())
        .patch(`/v1/user-integration/${saved.id}`)
        .set('Cookie', cookie)
        .send({ credentials: { username: '', api_key: '', accessToken: null } })
        .expect(200);

      expect(response.body.result.credentials).toEqual({ username: '' });
      const stored = await options.REPOSITORIES.userIntegration.findOneOrFail({
        where: { id: saved.id },
      });
      expect(stored.credentials).toEqual({
        username: '',
        api_key: 'super-secret',
        accessToken: 'oauth-token',
      });
    });

    it('(success) updates config', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/user-integration/${userIntegrationId}`)
        .set('Cookie', cookie)
        .send({
          config: { seedUrl: 'https://example.com' },
        })
        .expect(200);

      expect(response.body.result.config).toEqual({
        seedUrl: 'https://example.com',
      });
    });

    it('(error) returns 404 for a non-existent user integration', async () => {
      await request(app.getHttpServer())
        .patch('/v1/user-integration/00000000-0000-0000-0000-000000000000')
        .set('Cookie', cookie)
        .send({ pollIntervalMinutes: 30 })
        .expect(404);
    });

    it('(error) returns 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .patch(`/v1/user-integration/${userIntegrationId}`)
        .send({ pollIntervalMinutes: 30 })
        .expect(403);
    });

    it('(error) updates no integration but your own, even one shared with you', async () => {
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
        .patch(`/v1/user-integration/${otherIntegration.id}`)
        .set('Cookie', cookie)
        .send({ pollIntervalMinutes: 30 })
        .expect(404);

      const record = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: otherIntegration.id },
      });
      expect(record.pollIntervalMinutes).toBe(15);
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
        .patch(`/v1/user-integration/${otherIntegration.id}`)
        .set('Cookie', await createOutsiderCookie())
        .send({ pollIntervalMinutes: 30 })
        .expect(403);

      const record = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: otherIntegration.id },
      });
      expect(record.pollIntervalMinutes).not.toBe(30);
    });
  });
});
