import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { createUserAndSessionCookie, userMock } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';
import { OrganizationService } from '../../../src/v1/organization/organization.service';

// Every request runs in one organization, named by the organizationId query
// parameter, and only reaches what belongs to it (Trello ejNdM3Ei). Someone
// in two organizations has an integration in each.
describe('One organization per request (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let cookie: string;
  let defaultId: string;
  let acmeId: string;

  const server = () => options.app.getHttpServer();

  const integration = async (
    userId: string,
    organizationId: string,
    name: string,
  ) =>
    options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        organizationId,
        integrationDomain: 'hello-world',
        name,
      }),
    );

  const integrationNames = async (path: string, auth = { Cookie: '' }) => {
    const response = await request(server())
      .get(path)
      .set(auth.Cookie ? auth : { Cookie: cookie })
      .expect(200);
    return response.body.results.map((row: { name: string }) => row.name);
  };

  beforeAll(async () => {
    options = await App.init();
    await App.clearDatabase();
  });

  beforeEach(async () => {
    const created = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = created.cookie;
    defaultId = await defaultOrganizationId(options.dataSource);
    const acme = await options.app
      .get(OrganizationService)
      .createOne({ userId: created.user.id, name: 'Acme' });
    acmeId = acme.id;

    await integration(created.user.id, defaultId, 'Home Gmail');
    await integration(created.user.id, acmeId, 'Work Gmail');
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.close();
  });

  it('reaches only the named organization', async () => {
    expect(
      await integrationNames(
        `/v1/user-integration?organizationId=${defaultId}`,
      ),
    ).toEqual(['Home Gmail']);
    expect(
      await integrationNames(`/v1/user-integration?organizationId=${acmeId}`),
    ).toEqual(['Work Gmail']);
  });

  it('(error) 400 when someone in two names none', async () => {
    const response = await request(server())
      .get('/v1/user-integration')
      .set('Cookie', cookie)
      .expect(400);
    expect(JSON.stringify(response.body)).toContain('organization.required');
  });

  it("(error) 403 for an organization you aren't in", async () => {
    const response = await request(server())
      .get(
        '/v1/user-integration?organizationId=7c2a4f1e-3b8d-4e6a-9f0c-5d1b2e3a4c5d',
      )
      .set('Cookie', cookie)
      .expect(403);
    expect(JSON.stringify(response.body)).toContain('organization.not_member');
  });

  it('(error) 400 for an organizationId that is not a UUID', async () => {
    await request(server())
      .get('/v1/user-integration?organizationId=acme')
      .set('Cookie', cookie)
      .expect(400);
  });

  it('(error) 404 for a row by id in another organization, even your own', async () => {
    const [work] = await options.dataSource.query(
      'SELECT id FROM user_integration WHERE organization_id = $1',
      [acmeId],
    );
    await request(server())
      .get(`/v1/user-integration/${work.id}?organizationId=${defaultId}`)
      .set('Cookie', cookie)
      .expect(404);
  });

  it('an API key works only in the organization it was made in', async () => {
    const key = await request(server())
      .post(`/v1/api-key?organizationId=${acmeId}`)
      .set('Cookie', cookie)
      .send({ name: 'work' })
      .expect(201);
    const auth = { Authorization: `Bearer ${key.body.result.key}` };

    // With no organizationId, its own
    const own = await request(server())
      .get('/v1/user-integration')
      .set(auth)
      .expect(200);
    expect(own.body.results.map((row: { name: string }) => row.name)).toEqual([
      'Work Gmail',
    ]);

    // Naming another is refused, even one the owner is in
    await request(server())
      .get(`/v1/user-integration?organizationId=${defaultId}`)
      .set(auth)
      .expect(403);
  });

  it('a new integration goes in the organization the request runs in', async () => {
    const created = await request(server())
      .post(`/v1/user-integration?organizationId=${acmeId}`)
      .set('Cookie', cookie)
      .send({ integrationDomain: 'hello-world', credentials: {} })
      .expect(201);
    expect(created.body.result.organizationId).toBe(acmeId);
  });
});
