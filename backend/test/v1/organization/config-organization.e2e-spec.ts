import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { createUserAndSessionCookie, userMock } from '../../util/user.mock';
import {
  FAKE_LLM_API_KEY,
  FAKE_LLM_MODEL,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';

import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';
import { EmbeddingReindexQueue } from '../../../src/v1/user-integration-embedding-config/embedding-reindex.queue';

// Configs belong to an organization: the one the request runs in, named by
// its organizationId query parameter (Trello ejNdM3Ei). These check
// an organization other than the default one: someone is invited into it
// and made its owner, so every grant there is theirs. Embedding index calls
// and the reindex queue are stubbed, as in the embedding config specs.
describe('Configs in an organization other than the default (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let llm: FakeLlmServer;
  let ragBody: object;
  let embeddingBody: object;

  let adminCookie: string;
  let adminId: string;
  let defaultOrganizationId: string;
  let acmeId: string;
  let acmeOwnerCookie: string;
  let acmeOwnerId: string;

  const NON_EXISTENT_ID = '7c2a4f1e-3b8d-4e6a-9f0c-5d1b2e3a4c5d';

  const server = () => app.getHttpServer();

  const inOrganization = (path: string, organizationId?: string) =>
    organizationId ? `${path}?organizationId=${organizationId}` : path;

  const createRagConfig = (cookie: string, organizationId?: string) =>
    request(server())
      .post(inOrganization('/v1/rag-config', organizationId))
      .set('Cookie', cookie)
      .send(ragBody);

  const createEmbeddingConfig = (
    cookie: string,
    organizationId: string,
    body: object = {},
  ) =>
    request(server())
      .post(inOrganization('/v1/embedding-config', organizationId))
      .set('Cookie', cookie)
      .send({ ...embeddingBody, ...body });

  const createIntegration = async (
    cookie: string,
    organizationId?: string,
  ): Promise<string> => {
    const response = await request(server())
      .post(inOrganization('/v1/user-integration', organizationId))
      .set('Cookie', cookie)
      .send({ integrationDomain: 'hello-world', credentials: {} })
      .expect(201);
    return response.body.result.id;
  };

  const attachedConfigIds = async (userIntegrationId: string) => {
    const rows: { embedding_config_id: string }[] =
      await options.dataSource.query(
        'SELECT embedding_config_id FROM user_integration_embedding_config WHERE user_integration_id = $1 AND deleted_at IS NULL',
        [userIntegrationId],
      );
    return rows.map((row) => row.embedding_config_id);
  };

  const ragConfigOrganizationIds = async () => {
    const rows = await options.dataSource.query(
      'SELECT organization_id FROM rag_config',
    );
    return rows.map((row: any) => row.organization_id);
  };

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    ragBody = {
      provider: 'anthropic',
      apiKey: FAKE_LLM_API_KEY,
      model: FAKE_LLM_MODEL,
      baseUrl: llm.url,
      name: 'Acme answers',
    };
    embeddingBody = {
      provider: 'openai',
      apiKey: FAKE_LLM_API_KEY,
      model: 'fake-embedding',
      baseUrl: `${llm.url}/v1`,
      name: 'Acme embeddings',
    };
    options = await App.init();
    app = options.app;

    const openSearchService = app.get(EmbeddingOpenSearchService);
    jest
      .spyOn(openSearchService, 'provisionIndex')
      .mockResolvedValue(undefined);
    jest.spyOn(openSearchService, 'deleteIndex').mockResolvedValue(undefined);
    jest
      .spyOn(app.get(EmbeddingReindexQueue), 'add')
      .mockImplementation(async (_data: any, jobId: string) => ({
        id: jobId,
        queued: true,
      }));

    await App.clearDatabase();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await App.clearDatabase();
    await App.close();
    await llm.close();
  });

  beforeEach(async () => {
    const admin = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    adminCookie = admin.cookie;
    adminId = admin.user.id;
    const [defaultOrganization] = await options.dataSource.query(
      'SELECT id FROM organization WHERE is_default',
    );
    defaultOrganizationId = defaultOrganization.id;

    // A second organization, made by the admin, who owns it
    const acme = await request(server())
      .post('/v1/organization')
      .set('Cookie', adminCookie)
      .send({ name: 'Acme' })
      .expect(201);
    acmeId = acme.body.result.id;
    const [acmeMain] = await options.dataSource.query(
      'SELECT id FROM team WHERE organization_id = $1 AND is_default',
      [acmeId],
    );

    // Someone new, invited into Acme only
    const invitation = await request(server())
      .post(inOrganization('/v1/invitation', acmeId))
      .set('Cookie', adminCookie)
      .send({ email: 'acme@example.com', teamId: acmeMain.id })
      .expect(201);
    const signedUp = await request(server())
      .post(`/v1/invitation/${invitation.body.result.id}/sign-up`)
      .send({ name: 'Acme Owner', password: 'password123' })
      .expect(201);
    acmeOwnerCookie = signedUp.headers['set-cookie'][0];
    acmeOwnerId = signedUp.body.result.userId;
    // Joining is a yes of its own (Trello BKWs6MvD)
    await request(server())
      .post(`/v1/invitation/${invitation.body.result.id}/accept`)
      .set('Cookie', acmeOwnerCookie)
      .expect(201);

    // ...and given Acme, so they hold every grant in it
    await request(server())
      .post(`/v1/organization/${acmeId}/transfer`)
      .set('Cookie', adminCookie)
      .send({ ownerUserId: acmeOwnerId })
      .expect(200);
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  it('the invited owner is in Acme and not in the default organization', async () => {
    const rows = await options.dataSource.query(
      'SELECT organization_id FROM organization_user WHERE user_id = $1',
      [acmeOwnerId],
    );
    // Acme and the organization they got when signing up, not the default
    const ids = rows.map((row: any) => row.organization_id);
    expect(ids).toHaveLength(2);
    expect(ids).toContain(acmeId);
    const [{ id: defaultId }] = await options.dataSource.query(
      'SELECT id FROM organization WHERE is_default',
    );
    expect(ids).not.toContain(defaultId);
    const [acme] = await options.dataSource.query(
      'SELECT owner_user_id FROM organization WHERE id = $1',
      [acmeId],
    );
    expect(acme.owner_user_id).toBe(acmeOwnerId);
  });

  it("Acme's owner creates a config in Acme", async () => {
    const response = await createRagConfig(acmeOwnerCookie, acmeId).expect(201);

    expect(response.body.result.organizationId).toBe(acmeId);
    expect(await ragConfigOrganizationIds()).toEqual([acmeId]);
  });

  it('a member of both puts each config where they name it', async () => {
    // Acme's owner gives the admin the create grant in Acme
    await options.dataSource.query(
      `INSERT INTO organization_grant (organization_id, user_id, permission)
       VALUES ($1, $2, 'ragConfig.create')`,
      [acmeId, adminId],
    );

    const inAcme = await createRagConfig(adminCookie, acmeId).expect(201);
    const inDefault = await createRagConfig(
      adminCookie,
      defaultOrganizationId,
    ).expect(201);

    expect(inAcme.body.result.organizationId).toBe(acmeId);
    expect(inDefault.body.result.organizationId).toBe(defaultOrganizationId);
    expect((await ragConfigOrganizationIds()).sort()).toEqual(
      [acmeId, defaultOrganizationId].sort(),
    );
  });

  it('(error) 400 without an organizationId for someone in two', async () => {
    const response = await createRagConfig(adminCookie).expect(400);
    expect(JSON.stringify(response.body)).toContain('organization.required');
    expect(await ragConfigOrganizationIds()).toEqual([]);
  });

  it('(error) 403 and nothing saved in an organization the caller is not in', async () => {
    await createRagConfig(acmeOwnerCookie, defaultOrganizationId).expect(403);
    expect(await ragConfigOrganizationIds()).toEqual([]);
  });

  it('(error) 403 for an organization that does not exist, the same as one out of reach', async () => {
    await createRagConfig(acmeOwnerCookie, NON_EXISTENT_ID).expect(403);
    expect(await ragConfigOrganizationIds()).toEqual([]);
  });

  it("Acme's owner creates an embedding config in Acme", async () => {
    const response = await createEmbeddingConfig(
      acmeOwnerCookie,
      acmeId,
    ).expect(201);

    expect(response.body.result.organizationId).toBe(acmeId);
  });

  it("an Always Apply config in Acme attaches to its members' new integrations, and no one else's", async () => {
    const config = await createEmbeddingConfig(acmeOwnerCookie, acmeId, {
      alwaysApply: true,
    }).expect(201);

    const acmeIntegrationId = await createIntegration(acmeOwnerCookie, acmeId);
    expect(await attachedConfigIds(acmeIntegrationId)).toEqual([
      config.body.result.id,
    ]);

    // Someone only in the default organization
    const outsider = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    const outsiderIntegrationId = await createIntegration(outsider.cookie);
    expect(await attachedConfigIds(outsiderIntegrationId)).toEqual([]);
  });
});
