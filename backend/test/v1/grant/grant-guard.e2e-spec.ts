import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

// HasGrantResource / HasGrantAction on the real controllers (Trello
// jvDLQgTu). Test users are given `*`; these replace it with the grants a
// case needs.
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

  // Replace the user's grants with exactly these
  async function grantOnly(...permissions: string[]) {
    await options.dataSource.query('DELETE FROM "grant" WHERE user_id = $1', [
      userId,
    ]);
    for (const permission of permissions) {
      await options.dataSource.query(
        `INSERT INTO "grant" (user_id, organization_id, permission)
         VALUES ($1, $2, $3)`,
        [userId, organizationId, permission],
      );
    }
  }

  function get(path: string) {
    return request(app.getHttpServer()).get(path).set('Cookie', cookie);
  }

  describe('configs', () => {
    it('refuses every config endpoint without a grant on it', async () => {
      await grantOnly('ragConfig.readMany');

      await get('/v1/embedding-config').expect(403);
      await get(`/v1/embedding-config/${organizationId}`).expect(403);
      await request(app.getHttpServer())
        .post('/v1/embedding-config')
        .set('Cookie', cookie)
        .send({})
        .expect(403);
    });

    it('allows exactly the granted action', async () => {
      await grantOnly('embeddingConfig.readMany');

      await get('/v1/embedding-config').expect(200);
      await request(app.getHttpServer())
        .post('/v1/embedding-config')
        .set('Cookie', cookie)
        .send({})
        .expect(403);
    });

    it('reads config history with readOne on the config', async () => {
      await grantOnly('ragConfig.readMany');
      await get('/v1/rag-config-history').expect(403);

      await grantOnly('ragConfig.readOne');
      await get('/v1/rag-config-history').expect(200);
    });

    it('allows everything with *', async () => {
      await grantOnly('*');
      await get('/v1/embedding-config').expect(200);
      await get('/v1/agent-config/service-status').expect(200);
    });
  });

  describe('organizations and teams', () => {
    it('refuses team endpoints without a team grant', async () => {
      await grantOnly('organization.readOne');
      await get('/v1/team').expect(403);
      await get('/v1/team-user').expect(403);
      await get(`/v1/organization/${organizationId}`).expect(200);
    });

    it('lets anyone logged in create and list organizations', async () => {
      await grantOnly();
      await get('/v1/organization').expect(200);
      await get(`/v1/organization/${organizationId}`).expect(403);

      const acme = await request(app.getHttpServer())
        .post('/v1/organization')
        .set('Cookie', cookie)
        .send({ name: 'Acme' })
        .expect(201);

      // The creator gets `*` in Acme, which opens the endpoint
      await get(`/v1/organization/${acme.body.result.id}`).expect(200);
    });

    it('needs no grant for the first-run routes', async () => {
      await grantOnly();
      await request(app.getHttpServer())
        .get('/v1/organization/bootstrap-status')
        .expect(200);
      // Refused because an organization exists, not for lack of a grant
      await request(app.getHttpServer())
        .post('/v1/organization/bootstrap')
        .set('Cookie', cookie)
        .send({ name: 'Second' })
        .expect(409);
    });
  });

  describe('integrations and their content', () => {
    it('refuses each resource without its own grant', async () => {
      await grantOnly('userIntegration.readMany');

      await get('/v1/user-integration').expect(200);
      await get('/v1/user-integration-content').expect(403);
      await get('/v1/user-integration-content-task').expect(403);
      await get('/v1/user-integration-embedding-config').expect(403);
    });

    it('needs userIntegration.sync to sync', async () => {
      await grantOnly('userIntegration.readMany', 'userIntegration.readOne');

      await request(app.getHttpServer())
        .post(`/v1/user-integration/sync/${organizationId}`)
        .set('Cookie', cookie)
        .expect(403);
    });

    it('allows the .others form of an action', async () => {
      await grantOnly('userIntegrationContent.readMany.others');
      await get('/v1/user-integration-content').expect(200);
    });
  });

  describe('search', () => {
    it('refuses searching without search.results', async () => {
      await grantOnly('searchQuery.readMany');
      await get('/v1/search/results?query=hello').expect(403);
      await get('/v1/search-query').expect(200);
      await get('/v1/rag-output').expect(403);
      await get('/v1/agent-output').expect(403);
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
      await get('/v1/user/bootstrap-status').expect(200);
      await request(app.getHttpServer())
        .post('/v1/user-session')
        .send({ email: userMock.user.email, password: userMock.user.password })
        .expect(201);
    });

    it('refuses other users and sessions without a grant', async () => {
      await grantOnly();
      await get('/v1/user').expect(403);
      await get(`/v1/user/${userId}`).expect(403);
      await get('/v1/user-session').expect(403);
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
      await grantOnly('apiKey.readMany');
      await get('/v1/api-key').expect(200);
      await get('/v1/oauth-access-token').expect(403);
      await get('/v1/oauth-refresh-token').expect(403);
      await get('/v1/oauth-consent').expect(403);
      await get('/v1/oauth-client').expect(403);
    });
  });

  describe('the organization owner', () => {
    it('has * even without any grant', async () => {
      const [organization] = await options.dataSource.query(
        'SELECT owner_user_id FROM organization WHERE id = $1',
        [organizationId],
      );
      expect(organization.owner_user_id).toBe(ownerId);

      await options.dataSource.query('DELETE FROM "grant" WHERE user_id = $1', [
        ownerId,
      ]);
      for (const path of ['/v1/embedding-config', '/v1/user']) {
        await request(app.getHttpServer())
          .get(path)
          .set('Cookie', ownerCookie)
          .expect(200);
      }
    });
  });
});
