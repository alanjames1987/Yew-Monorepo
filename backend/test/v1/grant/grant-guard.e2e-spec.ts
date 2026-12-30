import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { onlyPermissions } from '../../util/as-member';

// HasGrantResource / HasGrantAction on the real controllers (Trello
// jvDLQgTu). Test users hold `*`; these leave them holding the baseline
// every member has (MEMBER_PERMISSIONS) plus just what a case needs
// (Trello pdbQfza6). So the cases use permissions outside the baseline:
// admin-only ones, and opt-in ones like configs and API keys.
describe('Grant guard on endpoints (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let cookie: string;
  let userId: string;
  let ownerCookie: string;
  let ownerId: string;
  let organizationId: string;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  beforeEach(async () => {
    // The first account owns the default organization, and an owner always
    // has `*`, so the limited user in these tests is the second one
    const owner = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    ownerCookie = owner.cookie;
    ownerId = owner.user.id;

    const me = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = me.cookie;
    userId = me.user.id;
    const [membership] = await options.dataSource.query(
      'SELECT organization_id FROM organization_user WHERE user_id = $1',
      [userId],
    );
    organizationId = membership.organization_id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  // Leave the user holding the baseline plus exactly these
  async function grantOnly(...permissions: string[]) {
    await onlyPermissions(options.dataSource, userId, permissions);
  }

  function get(path: string) {
    return request(app.getHttpServer()).get(path).set('Cookie', cookie);
  }

  describe('configs', () => {
    it('refuses every config endpoint without a grant on it', async () => {
      await grantOnly('ragConfig.read');

      await get('/v1/embedding-config').expect(403);
      await get(`/v1/embedding-config/${organizationId}`).expect(403);
      await request(app.getHttpServer())
        .post('/v1/embedding-config')
        .set('Cookie', cookie)
        .send({})
        .expect(403);
    });

    it('allows exactly the granted action', async () => {
      await grantOnly('embeddingConfig.read');

      await get('/v1/embedding-config').expect(200);
      await request(app.getHttpServer())
        .post('/v1/embedding-config')
        .set('Cookie', cookie)
        .send({})
        .expect(403);
    });

    it('reads config history with read on the config', async () => {
      await grantOnly('ragConfig.update');
      await get('/v1/rag-config-history').expect(403);

      await grantOnly('ragConfig.read');
      await get('/v1/rag-config-history').expect(200);
    });

    it('allows everything with *', async () => {
      await grantOnly('*');
      await get('/v1/embedding-config').expect(200);
      await get('/v1/agent-config/service-status').expect(200);
    });
  });

  describe('organizations and teams', () => {
    it('refuses changing teams without a grant for it', async () => {
      await grantOnly('organization.update');
      // Seeing teams is in the baseline; changing them isn't
      await get('/v1/team').expect(200);
      await request(app.getHttpServer())
        .post(`/v1/team?organizationId=${organizationId}`)
        .set('Cookie', cookie)
        .send({ name: 'Nope' })
        .expect(403);
      await request(app.getHttpServer())
        .post('/v1/team-user')
        .set('Cookie', cookie)
        .send({})
        .expect(403);
    });

    it('lets anyone logged in create and list organizations', async () => {
      await grantOnly();
      await get('/v1/organization').expect(200);
      await request(app.getHttpServer())
        .patch(`/v1/organization/${organizationId}`)
        .set('Cookie', cookie)
        .send({ name: 'Renamed' })
        .expect(403);

      const acme = await request(app.getHttpServer())
        .post('/v1/organization')
        .set('Cookie', cookie)
        .send({ name: 'Acme' })
        .expect(201);

      // The creator owns Acme, so holds `*` there, which opens the endpoint
      await request(app.getHttpServer())
        .patch(`/v1/organization/${acme.body.result.id}`)
        .set('Cookie', cookie)
        .send({ name: 'Acme Two' })
        .expect(200);
    });

    it('needs no grant to sign up', async () => {
      await grantOnly();
      await request(app.getHttpServer())
        .get('/v1/user/sign-up-status')
        .expect(200);
      // Refused because it isn't first run, not for lack of a grant
      const refused = await request(app.getHttpServer())
        .post('/v1/user/sign-up')
        .set('Cookie', cookie)
        .send({
          email: 'second@example.com',
          password: 'password123',
          organizationName: 'Second',
        })
        .expect(403);
      expect(refused.body.code).toBe('SIGN_UP_CLOSED');
    });
  });

  describe('integrations and their content', () => {
    // Your own integrations are the baseline: no grant needed
    it('every member reaches their own, with no grant', async () => {
      await grantOnly();
      await get('/v1/user-integration').expect(200);
      await get('/v1/user-integration-content').expect(200);
      await get('/v1/user-integration-content-task').expect(200);
      await get('/v1/user-integration-embedding-config').expect(200);
    });
  });

  describe('search', () => {
    it('every member searches, with no grant', async () => {
      await grantOnly();
      const search = await get('/v1/search/results?query=hello');
      expect(search.status).not.toBe(403);
      await get('/v1/search-query').expect(200);
    });

    it('lets anyone logged in save a search to their history', async () => {
      await grantOnly();
      const res = await request(app.getHttpServer())
        .post('/v1/search-query')
        .set('Cookie', cookie)
        .send({});
      expect(res.status).not.toBe(403);
    });
  });

  describe('users and sessions', () => {
    it('leaves logging in and your own account open', async () => {
      await grantOnly();

      await get('/v1/user/me').expect(200);
      await get('/v1/user-session/me').expect(200);
      await get('/v1/user/sign-up-status').expect(200);
      await request(app.getHttpServer())
        .post('/v1/user-session')
        .send({ email: userMock.user.email, password: userMock.user.password })
        .expect(201);
    });

    it('reaches only your own user and sessions without .others', async () => {
      await grantOnly();
      const users = await get('/v1/user').expect(200);
      expect(users.body.results.map((u: { id: string }) => u.id)).toEqual([
        userId,
      ]);
      await get(`/v1/user/${ownerId}`).expect(404);
      await get('/v1/user-session').expect(200);
    });

    it('logs out without a grant', async () => {
      await grantOnly();
      await request(app.getHttpServer())
        .delete('/v1/user-session/me')
        .set('Cookie', cookie)
        .expect((res) => expect(res.status).not.toBe(403));
    });
  });

  describe('API keys and OAuth', () => {
    it('refuses each without its own grant', async () => {
      await grantOnly('apiKey.read');
      await get('/v1/api-key').expect(200);
      await get('/v1/oauth-access-token').expect(403);
      await get('/v1/oauth-refresh-token').expect(403);
      await get('/v1/oauth-consent').expect(403);
      // Seeing which apps are registered is in the baseline
      await get('/v1/oauth-client').expect(200);
    });
  });

  describe('the organization owner', () => {
    // Owning it means holding `*` there, with no grant (Trello pdbQfza6)
    it('can do everything, with no grant at all', async () => {
      const [organization] = await options.dataSource.query(
        'SELECT owner_user_id FROM organization WHERE id = $1',
        [organizationId],
      );
      expect(organization.owner_user_id).toBe(ownerId);
      await options.dataSource.query(
        'DELETE FROM organization_grant WHERE user_id = $1',
        [ownerId],
      );

      await request(app.getHttpServer())
        .get('/v1/embedding-config')
        .set('Cookie', ownerCookie)
        .expect(200);
      await request(app.getHttpServer())
        .get(
          `/v1/organization-grant?organizationId=${organizationId}&userId=${userId}`,
        )
        .set('Cookie', ownerCookie)
        .expect(200);
    });
  });
});
