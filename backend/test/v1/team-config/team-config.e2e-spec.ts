import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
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

// A team's configs (Trello 8rgMr2wW): people on the team search and
// summarize with them without being able to read or list any config.
describe('Team configs (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let llm: FakeLlmServer;

  let adminCookie: string;
  let memberCookie: string;
  let memberId: string;
  let teamId: string;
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

  function setTeamConfig(cookie: string, body: object) {
    return request(server())
      .put('/v1/team-config')
      .set('Cookie', cookie)
      .send({ teamId, ...body });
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

    ragConfigId = await createRagConfig('Team answers');
    otherRagConfigId = await createRagConfig('Not for the team');

    // The member is alone on a team that can't read configs
    await onlyPermissions(options.dataSource, memberId, NO_CONFIG_READS);
    const [team] = await options.dataSource.query(
      'SELECT team_id AS id FROM team_user WHERE user_id = $1',
      [memberId],
    );
    teamId = team.id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('setting them', () => {
    it('an admin sets and reads a team’s configs', async () => {
      const empty = await request(server())
        .get('/v1/team-config')
        .query({ teamId })
        .set('Cookie', adminCookie)
        .expect(200);
      expect(empty.body.result.ragConfigId).toBeNull();

      const set = await setTeamConfig(adminCookie, { ragConfigId }).expect(200);
      expect(set.body.result.ragConfigId).toBe(ragConfigId);

      const cleared = await setTeamConfig(adminCookie, {
        ragConfigId: null,
      }).expect(200);
      expect(cleared.body.result.ragConfigId).toBeNull();
    });

    it("refuses someone who isn't an admin", async () => {
      await setTeamConfig(memberCookie, { ragConfigId }).expect(403);
    });

    it("refuses a config that doesn't exist in the organization", async () => {
      await setTeamConfig(adminCookie, {
        ragConfigId: '00000000-0000-4000-8000-000000000000',
      }).expect(422);
    });
  });

  describe('using them', () => {
    beforeEach(async () => {
      await setTeamConfig(adminCookie, { ragConfigId }).expect(200);
    });

    it("the member can't list or read configs", async () => {
      await request(server())
        .get('/v1/rag-config')
        .set('Cookie', memberCookie)
        .expect(403);
    });

    it("a search gets the team's config when its maker can't pick one", async () => {
      const response = await request(server())
        .post('/v1/search-query')
        .set('Cookie', memberCookie)
        .send({ q: 'hello' })
        .expect(201);
      expect(response.body.result.query.ragConfigId).toBe(ragConfigId);
    });

    it('someone who can pick configs keeps their choice, none included', async () => {
      const response = await request(server())
        .post('/v1/search-query')
        .set('Cookie', adminCookie)
        .send({ q: 'hello' })
        .expect(201);
      expect(response.body.result.query.ragConfigId).toBeUndefined();
    });

    it("the team's config can be used, and no other", async () => {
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

    it('the member gets a summary with it', async () => {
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
