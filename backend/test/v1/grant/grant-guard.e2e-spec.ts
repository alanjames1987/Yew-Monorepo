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
});
