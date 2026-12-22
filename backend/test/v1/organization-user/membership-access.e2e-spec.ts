import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';
import { shareWithMain } from '../../util/as-member';
import { OrganizationUserService } from '../../../src/v1/organization-user/organization-user.service';
import { systemCaller } from '../../../src/common/permission/caller';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';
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
    // Shared with a team I'm on (Trello 8rgMr2wW)
    await shareWithMain(options.dataSource, theirIntegrationId);
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  // Through the service, which also stops sharing their integrations with
  // the organization's teams
  async function leaveOrganization(userId: string) {
    const memberships = await options.dataSource.query(
      'SELECT id FROM organization_user WHERE user_id = $1',
      [userId],
    );
    for (const membership of memberships) {
      await options.app
        .get(OrganizationUserService)
        .deleteOne(systemCaller('test: someone leaves'), membership.id);
    }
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

  it('sees embedding configs on a shared integration, but only its owner changes them', async () => {
    const config = await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', myCookie)
      .send({
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: 'fake-embedding',
        baseUrl: `${llm.url}/v1`,
        name: 'Shared embeddings',
      })
      .expect(201);

    // Sharing gives me read access only (Trello pdbQfza6)
    await request(app.getHttpServer())
      .post('/v1/user-integration-embedding-config')
      .set('Cookie', myCookie)
      .send({
        userIntegrationId: theirIntegrationId,
        embeddingConfigId: config.body.result.id,
      })
      .expect(403);

    const attached = await request(app.getHttpServer())
      .post('/v1/user-integration-embedding-config')
      .set('Cookie', theirCookie)
      .send({
        userIntegrationId: theirIntegrationId,
        embeddingConfigId: config.body.result.id,
      })
      .expect(201);
    const attachmentId = attached.body.result.id;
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
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/v1/user-integration-embedding-config/${attachmentId}`)
      .set('Cookie', theirCookie)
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
