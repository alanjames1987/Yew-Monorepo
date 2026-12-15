import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { onlyPermissions } from '../../util/as-member';

// API keys (Trello TcetCGoM): the raw key is a UUID returned exactly once at
// creation, stored only as a SHA-256 digest, and accepted as
// `Authorization: Bearer <key>` on any guarded route. These tests pin the
// security-critical behaviour: the raw key is never re-exposed, a live key
// authenticates, and an invalid/revoked/other-user key does not.
describe('ApiKeyController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;

  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  function createKey(body: any = {}, as = cookie) {
    return request(app.getHttpServer())
      .post('/v1/api-key')
      .set('Cookie', as)
      .send(body);
  }

  function listKeys(auth: { cookie?: string; bearer?: string }) {
    const req = request(app.getHttpServer()).get('/v1/api-key');
    if (auth.cookie) req.set('Cookie', auth.cookie);
    if (auth.bearer) req.set('Authorization', `Bearer ${auth.bearer}`);
    return req;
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

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = values.cookie;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('POST /v1/api-key', () => {
    it('(success) returns the full key once, with a matching masked form', async () => {
      const response = await createKey({ name: 'CI key' }).expect(201);

      expect(response.body.operation).toBe('apiKey.createOne');
      expect(response.body.result.name).toBe('CI key');
      expect(response.body.result.id).toBeDefined();
      expect(response.body.result.key).toMatch(UUID_RE);

      const lastSegment = response.body.result.key.split('-').pop();
      expect(response.body.result.maskedKey).toBe(
        `########-####-####-####-${lastSegment}`,
      );
    });

    it('(success) the name is optional', async () => {
      const response = await createKey({}).expect(201);

      expect(response.body.result.name).toBeNull();
      expect(response.body.result.key).toMatch(UUID_RE);
    });
  });

  describe('GET /v1/api-key', () => {
    it('(success) lists keys masked and never returns the raw key', async () => {
      await createKey({ name: 'one' }).expect(201);

      const response = await listKeys({ cookie }).expect(200);

      expect(response.body.results).toHaveLength(1);
      expect(response.body.results[0].key).toBeUndefined();
      expect(response.body.results[0].maskedKey).toMatch(
        /^########-####-####-####-[0-9a-f]{12}$/,
      );
    });
  });

  describe('Authorization: Bearer <key>', () => {
    it('(success) a live key authenticates a guarded request with no session', async () => {
      const created = await createKey({ name: 'bearer' }).expect(201);

      const response = await listKeys({
        bearer: created.body.result.key,
      }).expect(200);

      expect(response.body.results).toHaveLength(1);
    });

    it('(error) 403 for an invalid bearer key', async () => {
      await listKeys({ bearer: 'not-a-real-key' }).expect(403);
    });

    it('(error) 403 once a key has been revoked', async () => {
      const created = await createKey({ name: 'temp' }).expect(201);
      const key = created.body.result.key;

      await request(app.getHttpServer())
        .delete(`/v1/api-key/${created.body.result.id}`)
        .set('Cookie', cookie)
        .expect(204);

      await listKeys({ bearer: key }).expect(403);
    });
  });

  describe('PATCH /v1/api-key/:id', () => {
    it('(success) updates the name and never leaks the key', async () => {
      const created = await createKey({ name: 'old' }).expect(201);

      const response = await request(app.getHttpServer())
        .patch(`/v1/api-key/${created.body.result.id}`)
        .set('Cookie', cookie)
        .send({ name: 'new' })
        .expect(200);

      expect(response.body.result.name).toBe('new');
      expect(response.body.result.key).toBeUndefined();
    });
  });

  describe('ownership', () => {
    it("(error) a user cannot read or revoke another user's key", async () => {
      const created = await createKey({ name: 'mine' }).expect(201);
      const id = created.body.result.id;

      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      // Can use API keys, but not other people's (no `.others`)
      await onlyPermissions(options.dataSource, other.user.id, [
        'apiKey.readOne',
        'apiKey.deleteOne',
      ]);

      await request(app.getHttpServer())
        .get(`/v1/api-key/${id}`)
        .set('Cookie', other.cookie)
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/v1/api-key/${id}`)
        .set('Cookie', other.cookie)
        .expect(404);
    });
  });

  describe('ownership by an admin', () => {
    it("an organization admin (`*`, so apiKey.readOne.others) can read a member's key", async () => {
      const created = await createKey({ name: 'mine' }).expect(201);

      // test users hold `*` in the default organization
      const admin = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });

      await request(app.getHttpServer())
        .get(`/v1/api-key/${created.body.result.id}`)
        .set('Cookie', admin.cookie)
        .expect(200);
    });
  });

  describe('DELETE /v1/api-key/:id', () => {
    it('(success) revokes and drops the key from the list', async () => {
      const created = await createKey({ name: 'bye' }).expect(201);

      await request(app.getHttpServer())
        .delete(`/v1/api-key/${created.body.result.id}`)
        .set('Cookie', cookie)
        .expect(204);

      const response = await listKeys({ cookie }).expect(200);
      expect(response.body.results).toHaveLength(0);
    });
  });
});
