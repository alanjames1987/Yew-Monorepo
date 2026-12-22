import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';
import { onlyPermissions } from '../../util/as-member';
import {
  FAKE_LLM_API_KEY,
  FAKE_LLM_MODEL,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';
import { loadCaller } from '../../../src/common/permission/caller';
import { MEMBER_PERMISSIONS } from '../../../src/v1/permission/permission.list';
import { RagConfigService } from '../../../src/v1/rag-config/rag-config.service';
import { RagConfigNotFoundError } from '../../../src/v1/rag-config/rag-config.error';

// An admin chooses the configs someone searches with (Trello 8rgMr2wW).
// They then search and summarize with them without being able to read or
// list any config.
describe('Settings chosen by an admin (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let llm: FakeLlmServer;

  let adminCookie: string;
  let memberCookie: string;
  let memberId: string;
  let ragConfigId: string;
  let otherRagConfigId: string;

  // Everything for themselves except reading or listing configs
  const NO_CONFIG_READS = MEMBER_PERMISSIONS.filter(
    (p) => !/^(embedding|rag|agent|rerank|citation)Config\.read/.test(p),
  );

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
    await llm.close();
  });

  const server = () => app.getHttpServer();

  async function createRagConfig(name: string): Promise<string> {
    const response = await request(server())
      .post('/v1/rag-config')
      .set('Cookie', adminCookie)
      .send({
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'anthropic',
        apiKey: FAKE_LLM_API_KEY,
        model: FAKE_LLM_MODEL,
        baseUrl: llm.url,
        name,
        prompt: 'Answer briefly.',
      })
      .expect(201);
    return response.body.result.id;
  }

  function setTheirs(cookie: string, body: object) {
    return request(server())
      .patch('/v1/user-setting')
      .set('Cookie', cookie)
      .send({ userId: memberId, ...body });
  }

  beforeEach(async () => {
    const admin = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    adminCookie = admin.cookie;
    const member = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    memberCookie = member.cookie;
    memberId = member.user.id;

    ragConfigId = await createRagConfig('Their answers');
    otherRagConfigId = await createRagConfig('Not theirs');

    await onlyPermissions(options.dataSource, memberId, NO_CONFIG_READS);
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('choosing them', () => {
    it("an admin reads and sets someone's settings", async () => {
      const before = await request(server())
        .get('/v1/user-setting')
        .query({ userId: memberId })
        .set('Cookie', adminCookie)
        .expect(200);
      expect(before.body.result).toMatchObject({
        userId: memberId,
        defaultRagConfigId: null,
      });

      const set = await setTheirs(adminCookie, {
        defaultRagConfigId: ragConfigId,
      }).expect(200);
      expect(set.body.result.defaultRagConfigId).toBe(ragConfigId);

      // It's theirs, not the admin's
      const mine = await request(server())
        .get('/v1/user-setting')
        .set('Cookie', adminCookie)
        .expect(200);
      expect(mine.body.result.defaultRagConfigId).toBeNull();
    });

    it("someone else can't read or set another person's", async () => {
      const admin = await request(server())
        .get('/v1/user-setting')
        .set('Cookie', adminCookie)
        .expect(200);
      await request(server())
        .get('/v1/user-setting')
        .query({ userId: admin.body.result.userId })
        .set('Cookie', memberCookie)
        .expect(404);
      await request(server())
        .patch('/v1/user-setting')
        .set('Cookie', memberCookie)
        .send({ userId: admin.body.result.userId, defaultRagConfigId: null })
        .expect(404);
    });

    it("refuses a config from an organization they aren't in", async () => {
      await setTheirs(adminCookie, {
        defaultRagConfigId: '00000000-0000-4000-8000-000000000000',
      }).expect(404);
    });
  });

  describe('using them', () => {
    beforeEach(async () => {
      await setTheirs(adminCookie, { defaultRagConfigId: ragConfigId }).expect(
        200,
      );
    });

    it("they can't list or read configs", async () => {
      await request(server())
        .get('/v1/rag-config')
        .set('Cookie', memberCookie)
        .expect(403);
    });

    it('their searches get the configs in their settings', async () => {
      const response = await request(server())
        .post('/v1/search-query')
        .set('Cookie', memberCookie)
        .send({ q: 'hello' })
        .expect(201);
      expect(response.body.result.query.ragConfigId).toBe(ragConfigId);
    });

    it('someone who can list configs but not read them gets their settings (QapeQbl2)', async () => {
      await onlyPermissions(options.dataSource, memberId, [
        ...NO_CONFIG_READS,
        'ragConfig.readMany',
      ]);
      // They can list them, but not pick one
      await request(server())
        .get('/v1/rag-config')
        .set('Cookie', memberCookie)
        .expect(200);
      const response = await request(server())
        .post('/v1/search-query')
        .set('Cookie', memberCookie)
        .send({ q: 'hello' })
        .expect(201);
      expect(response.body.result.query.ragConfigId).toBe(ragConfigId);
    });

    it('someone who can pick configs keeps their choice, none included', async () => {
      await request(server())
        .patch('/v1/user-setting')
        .set('Cookie', adminCookie)
        .send({ defaultRagConfigId: ragConfigId })
        .expect(200);
      const response = await request(server())
        .post('/v1/search-query')
        .set('Cookie', adminCookie)
        .send({ q: 'hello' })
        .expect(201);
      expect(response.body.result.query.ragConfigId).toBeUndefined();
    });

    it('the config in their settings can be used, and no other', async () => {
      const service = options.app.get(RagConfigService);
      const caller = await loadCaller(options.dataSource, memberId);

      const config = await service.readOneWithCredentialsForUser(
        caller,
        ragConfigId,
      );
      expect(config.id).toBe(ragConfigId);

      await expect(
        service.readOneWithCredentialsForUser(caller, otherRagConfigId),
      ).rejects.toBeInstanceOf(RagConfigNotFoundError);
    });

    it('they get a summary with it', async () => {
      const created = await request(server())
        .post('/v1/search-query')
        .set('Cookie', memberCookie)
        .send({ q: 'hello' })
        .expect(201);

      const response = await request(server())
        .get('/v1/search/rag')
        .query({ searchQueryId: created.body.result.id })
        .set('Cookie', memberCookie)
        .expect(200);
      expect(response.text).toContain('"type":"done"');
      expect(response.text).not.toContain('"type":"error"');
    });
  });
});
