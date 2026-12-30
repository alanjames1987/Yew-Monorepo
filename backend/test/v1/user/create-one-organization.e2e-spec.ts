import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { createUserAndSessionCookie, userMock } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';
import { onlyPermissions } from '../../util/as-member';
import { inOrganization } from '../../util/in-organization';

// A new account joins the organization and team the request names, like an
// invitation (Trello knf4qkWY). Acme is set up as in
// config-organization.e2e-spec.ts: the admin makes it, invites someone onto
// its Main team and gives it to them.
describe('POST /v1/user in an organization (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let adminCookie: string;
  let defaultId: string;
  let defaultMainId: string;
  let acmeId: string;
  let acmeMainId: string;
  let acmeOwnerCookie: string;

  const NON_EXISTENT_ID = '7c2a4f1e-3b8d-4e6a-9f0c-5d1b2e3a4c5d';
  const NEW_EMAIL = 'new@example.com';

  const server = () => app.getHttpServer();

  const mainTeamOf = async (organizationId: string): Promise<string> => {
    const [main] = await options.dataSource.query(
      'SELECT id FROM team WHERE organization_id = $1 AND is_default',
      [organizationId],
    );
    return main.id;
  };

  // In the organization the body names, moved to the address (Trello
  // ejNdM3Ei)
  const createUser = (cookie: string, body: object) => {
    const moved = inOrganization('/v1/user', {
      name: 'New',
      email: NEW_EMAIL,
      password: 'password',
      ...body,
    });
    return request(server())
      .post(moved.path)
      .set('Cookie', cookie)
      .send(moved.body);
  };

  const userRow = async () =>
    (
      await options.dataSource.query('SELECT id FROM "user" WHERE email = $1', [
        NEW_EMAIL,
      ])
    )[0];

  const organizationsOf = async (userId: string) =>
    (
      await options.dataSource.query(
        'SELECT organization_id FROM organization_user WHERE user_id = $1',
        [userId],
      )
    ).map((row: any) => row.organization_id);

  const teamsOf = async (userId: string) =>
    (
      await options.dataSource.query(
        'SELECT team_id FROM team_user WHERE user_id = $1',
        [userId],
      )
    )
      .map((row: any) => row.team_id)
      .sort();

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
    const admin = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    adminCookie = admin.cookie;
    defaultId = await defaultOrganizationId(options.dataSource);
    defaultMainId = await mainTeamOf(defaultId);

    const acme = await request(server())
      .post('/v1/organization')
      .set('Cookie', adminCookie)
      .send({ name: 'Acme' })
      .expect(201);
    acmeId = acme.body.result.id;
    acmeMainId = await mainTeamOf(acmeId);

    // Someone invited into Acme only, then given it
    const invitation = await request(server())
      .post(`/v1/invitation?organizationId=${acmeId}`)
      .set('Cookie', adminCookie)
      .send({ email: 'acme@example.com', teamId: acmeMainId })
      .expect(201);
    const signedUp = await request(server())
      .post(`/v1/invitation/${invitation.body.result.id}/sign-up`)
      .send({ name: 'Acme Owner', password: 'password123' })
      .expect(201);
    acmeOwnerCookie = signedUp.headers['set-cookie'][0];
    await request(server())
      .post(`/v1/organization/${acmeId}/transfer`)
      .set('Cookie', adminCookie)
      .send({ ownerUserId: signedUp.body.result.userId })
      .expect(200);
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  it('puts the account in the named organization, its Main team and the chosen team, and not the default organization', async () => {
    // Acme's owner makes a second team there
    const sales = await request(server())
      .post(`/v1/team?organizationId=${acmeId}`)
      .set('Cookie', acmeOwnerCookie)
      .send({ name: 'Sales' })
      .expect(201);
    const salesId = sales.body.result.id;

    const response = await createUser(acmeOwnerCookie, {
      organizationId: acmeId,
      teamId: salesId,
    }).expect(201);

    const userId = response.body.result.id;
    expect(await organizationsOf(userId)).toEqual([acmeId]);
    expect(await teamsOf(userId)).toEqual([acmeMainId, salesId].sort());
  });

  it("lets Acme's owner create an account on Acme's Main team, once", async () => {
    const response = await createUser(acmeOwnerCookie, {
      organizationId: acmeId,
      teamId: acmeMainId,
    }).expect(201);

    const userId = response.body.result.id;
    expect(await organizationsOf(userId)).toEqual([acmeId]);
    expect(await teamsOf(userId)).toEqual([acmeMainId]);
  });

  it('refuses the default organization to someone without user.create there, and saves nothing', async () => {
    await createUser(acmeOwnerCookie, {
      organizationId: defaultId,
      teamId: defaultMainId,
    }).expect(403);

    expect(await userRow()).toBeUndefined();
  });

  it('refuses an unknown organization like one you have no grant in', async () => {
    await createUser(adminCookie, {
      organizationId: NON_EXISTENT_ID,
      teamId: defaultMainId,
    }).expect(403);

    expect(await userRow()).toBeUndefined();
  });

  it('refuses a team from another organization, as an invitation does, and saves nothing', async () => {
    await createUser(adminCookie, {
      organizationId: defaultId,
      teamId: acmeMainId,
    }).expect(404);

    expect(await userRow()).toBeUndefined();
  });

  it('needs organizationUser.create there too, and leaves nothing half-made without it', async () => {
    const helper = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    await onlyPermissions(options.dataSource, helper.user.id, ['user.create']);

    await createUser(helper.cookie, {
      organizationId: defaultId,
      teamId: defaultMainId,
    }).expect(403);

    expect(await userRow()).toBeUndefined();
  });

  it('requires an organization and teamId', async () => {
    await createUser(adminCookie, { teamId: defaultMainId }).expect(400);
    await createUser(adminCookie, { organizationId: defaultId }).expect(400);

    expect(await userRow()).toBeUndefined();
  });
});
