import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import {
  FAKE_LLM_API_KEY,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';
import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';
import { EmbeddingReindexProducer } from '../../../src/v1/user-integration-embedding-config/embedding-reindex.producer';

// Integrations and their content belong to users. Members of an organization
// reach each other's through current membership, not an organization id on
// the row (Trello Is7LcIGz): leaving the organization hides them again.
describe('Organization membership access (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let llm: FakeLlmServer;

  let myCookie: string;
  let theirCookie: string;
  let theirUserId: string;
  let theirIntegrationId: string;

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    options = await App.init();
    app = options.app;

    const openSearchService = app.get(EmbeddingOpenSearchService);
    jest
      .spyOn(openSearchService, 'provisionIndex')
      .mockResolvedValue(undefined);
    jest.spyOn(openSearchService, 'deleteIndex').mockResolvedValue(undefined);
    jest
      .spyOn(openSearchService, 'deleteChunksByContentId')
      .mockResolvedValue(undefined);
    jest
      .spyOn(app.get(EmbeddingReindexProducer), 'enqueueReindex')
      .mockResolvedValue(undefined);

    await App.clearDatabase();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await App.clearDatabase();
    await App.close();
    await llm.close();
  });

  beforeEach(async () => {
    const me = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    myCookie = me.cookie;

    const them = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    theirCookie = them.cookie;
    theirUserId = them.user.id;

    const integration = await request(app.getHttpServer())
      .post('/v1/user-integration')
      .set('Cookie', theirCookie)
      .send({ integrationDomain: 'hello-world', credentials: {} })
      .expect(201);
    theirIntegrationId = integration.body.result.id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  async function leaveOrganization(userId: string) {
    await options.dataSource.query(
      'DELETE FROM organization_user WHERE user_id = $1',
      [userId],
    );
  }

  function get(path: string) {
    return request(app.getHttpServer()).get(path).set('Cookie', myCookie);
  }

  it("lists another member's integration until they leave", async () => {
    const before = await get('/v1/user-integration').expect(200);
    expect(before.body.results.map((r) => r.id)).toContain(theirIntegrationId);
    expect(before.body.results[0].organizationId).toBeUndefined();

    await leaveOrganization(theirUserId);

    const after = await get('/v1/user-integration').expect(200);
    expect(after.body.results.map((r) => r.id)).not.toContain(
      theirIntegrationId,
    );
    await get(`/v1/user-integration/${theirIntegrationId}`).expect(404);
  });

  it("lists another member's content until they leave", async () => {
    const content = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: theirUserId,
        userIntegrationId: theirIntegrationId,
        integrationDomain: 'hello-world',
        content: {},
        contentSize: 1,
        externalId: 'theirs-1',
        externalTimestamp: new Date(),
      }),
    );

    const listed = await get(
      `/v1/user-integration-content?inUserIntegrationIds[]=${theirIntegrationId}`,
    ).expect(200);
    expect(listed.body.results.map((r) => r.id)).toEqual([content.id]);

    await leaveOrganization(theirUserId);

    const hidden = await get(
      `/v1/user-integration-content?inUserIntegrationIds[]=${theirIntegrationId}`,
    ).expect(200);
    expect(hidden.body.results).toHaveLength(0);
  });

  it("lists, reads and detaches embedding configs on another member's integration", async () => {
    const config = await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', myCookie)
      .send({
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: 'fake-embedding',
        baseUrl: `${llm.url}/v1`,
        name: 'Shared embeddings',
      })
      .expect(201);

    const attached = await request(app.getHttpServer())
      .post('/v1/user-integration-embedding-config')
      .set('Cookie', myCookie)
      .send({
        userIntegrationId: theirIntegrationId,
        embeddingConfigId: config.body.result.id,
      })
      .expect(201);
    const attachmentId = attached.body.result.id;
    // Still recorded against the integration's owner
    expect(attached.body.result.userId).toBe(theirUserId);

    const listed = await get(
      `/v1/user-integration-embedding-config?inUserIntegrationIds[]=${theirIntegrationId}`,
    ).expect(200);
    expect(listed.body.results.map((r) => r.id)).toEqual([attachmentId]);

    await get(`/v1/user-integration-embedding-config/${attachmentId}`).expect(
      200,
    );

    await request(app.getHttpServer())
      .delete(`/v1/user-integration-embedding-config/${attachmentId}`)
      .set('Cookie', myCookie)
      .expect(204);
  });

  it("lists another member's content tasks until they leave", async () => {
    const [task] = await options.dataSource.query(
      `INSERT INTO user_integration_content_task
         (user_id, user_integration_id, integration_domain, task_type, status)
       VALUES ($1, $2, 'hello-world', 'poll', 'completed')
       RETURNING id`,
      [theirUserId, theirIntegrationId],
    );

    const listed = await get('/v1/user-integration-content-task').expect(200);
    expect(listed.body.results.map((r) => r.id)).toContain(task.id);
    await get(`/v1/user-integration-content-task/${task.id}`).expect(200);

    await leaveOrganization(theirUserId);

    const hidden = await get('/v1/user-integration-content-task').expect(200);
    expect(hidden.body.results.map((r) => r.id)).not.toContain(task.id);
  });

  it('403s for someone outside every organization', async () => {
    await leaveOrganization(theirUserId);
    for (const path of [
      '/v1/user-integration',
      '/v1/user-integration-content',
      '/v1/user-integration-embedding-config',
      '/v1/user-integration-content-task',
    ]) {
      await request(app.getHttpServer())
        .get(path)
        .set('Cookie', theirCookie)
        .expect(403);
    }
  });
});
