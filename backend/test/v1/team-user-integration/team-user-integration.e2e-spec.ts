import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { asMember } from '../../util/as-member';
import { OrganizationService } from '../../../src/v1/organization/organization.service';
import { OrganizationUserService } from '../../../src/v1/organization-user/organization-user.service';
import { systemCaller } from '../../../src/common/permission/caller';

// Sharing integrations with teams (Trello 8rgMr2wW), like GitHub repos:
// everyone on a team reads what's shared with it, and nothing else of
// anyone's (Trello pdbQfza6).
describe('Sharing integrations with teams (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let ownerCookie: string;
  let ownerId: string;
  let teammateCookie: string;
  let teammateId: string;
  let organizationId: string;
  let salesId: string;
  let sharedId: string;
  let privateId: string;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  const server = () => app.getHttpServer();
  const query = (sql: string, parameters: unknown[] = []) =>
    options.dataSource.query(sql, parameters);

  async function integration(userId: string, name: string) {
    const saved = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        integrationDomain: 'hello-world',
        name,
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );
    return saved.id as string;
  }

  async function namesSeenBy(cookie: string): Promise<string[]> {
    const response = await request(server())
      .get('/v1/user-integration')
      .set('Cookie', cookie)
      .expect(200);
    return response.body.results
      .map((row: { name: string }) => row.name)
      .sort();
  }

  beforeEach(async () => {
    // Someone else owns the organization (and so holds `*`)
    await createUserAndSessionCookie({
      options,
      user: { ...userMock.user, email: 'organization-owner@test.com' },
    });
    const owner = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    ownerCookie = owner.cookie;
    ownerId = owner.user.id;
    const teammate = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    teammateCookie = teammate.cookie;
    teammateId = teammate.user.id;
    // Both are plain members, so only Sales decides what they share
    await asMember(options.dataSource, ownerId);
    await asMember(options.dataSource, teammateId);

    const [organization] = await query(
      'SELECT id FROM organization WHERE is_default',
    );
    organizationId = organization.id;

    // Sales: both of them, so they see what each other shares with it
    const [sales] = await query(
      `INSERT INTO team (organization_id, name) VALUES ($1, 'Sales') RETURNING id`,
      [organizationId],
    );
    salesId = sales.id;
    for (const userId of [ownerId, teammateId]) {
      await query(
        'INSERT INTO team_user (organization_id, team_id, user_id) VALUES ($1, $2, $3)',
        [organizationId, salesId, userId],
      );
    }

    sharedId = await integration(ownerId, 'Work Gmail');
    privateId = await integration(ownerId, 'Personal Gmail');
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  function share(cookie: string, userIntegrationId: string, teamId = salesId) {
    return request(server())
      .post('/v1/team-user-integration')
      .set('Cookie', cookie)
      .send({ teamId, userIntegrationId });
  }

  it('nothing shows to the team until the owner shares it', async () => {
    expect(await namesSeenBy(teammateCookie)).toEqual([]);

    const response = await share(ownerCookie, sharedId).expect(201);
    expect(response.body.result).toMatchObject({
      teamName: 'Sales',
      userIntegrationName: 'Work Gmail',
    });

    // Only the shared one; the personal one stays private
    expect(await namesSeenBy(teammateCookie)).toEqual(['Work Gmail']);
    expect(await namesSeenBy(ownerCookie)).toEqual([
      'Personal Gmail',
      'Work Gmail',
    ]);
  });

  it('the owner can stop sharing it', async () => {
    const shared = await share(ownerCookie, sharedId).expect(201);
    await request(server())
      .delete(`/v1/team-user-integration/${shared.body.result.id}`)
      .set('Cookie', ownerCookie)
      .expect(204);
    expect(await namesSeenBy(teammateCookie)).toEqual([]);
  });

  it('only the owner can share or unshare it', async () => {
    await share(teammateCookie, sharedId).expect(422);

    const shared = await share(ownerCookie, sharedId).expect(201);
    await request(server())
      .delete(`/v1/team-user-integration/${shared.body.result.id}`)
      .set('Cookie', teammateCookie)
      .expect(404);
  });

  it("can't share with a team in an organization you're not in", async () => {
    // Acme is the teammate's; the owner isn't in it
    const acme = await options.app
      .get(OrganizationService)
      .createOne({ userId: teammateId, name: 'Acme' });
    const [team] = await query(
      'SELECT id FROM team WHERE organization_id = $1 AND is_default',
      [acme.id],
    );
    await share(ownerCookie, sharedId, team.id).expect(422);
  });

  it("can't share an integration with a team in another of your organizations", async () => {
    // Acme is the owner's own, so they're in both; the integration is in
    // Default, so it can only be shared with Default's teams (Trello
    // ejNdM3Ei), whichever organization the request names
    const acme = await options.app
      .get(OrganizationService)
      .createOne({ userId: ownerId, name: 'Acme' });
    const [team] = await query(
      'SELECT id FROM team WHERE organization_id = $1 AND is_default',
      [acme.id],
    );
    for (const organization of [organizationId, acme.id]) {
      await request(server())
        .post(`/v1/team-user-integration?organizationId=${organization}`)
        .set('Cookie', ownerCookie)
        .send({ teamId: team.id, userIntegrationId: sharedId })
        .expect(422);
    }
  });

  it('lists shares on the team page and the integration page', async () => {
    await share(ownerCookie, sharedId).expect(201);

    const byTeam = await request(server())
      .get('/v1/team-user-integration')
      .query({ teamId: salesId })
      .set('Cookie', teammateCookie)
      .expect(200);
    expect(
      byTeam.body.results.map(
        (r: { userIntegrationName: string }) => r.userIntegrationName,
      ),
    ).toEqual(['Work Gmail']);

    const byIntegration = await request(server())
      .get('/v1/team-user-integration')
      .query({ userIntegrationId: privateId })
      .set('Cookie', ownerCookie)
      .expect(200);
    expect(byIntegration.body.results).toEqual([]);
  });

  it('someone leaving the organization stops sharing their integrations there', async () => {
    const theirs = await integration(teammateId, 'Teammate Gmail');
    await share(teammateCookie, theirs).expect(201);

    const [membership] = await query(
      'SELECT id FROM organization_user WHERE user_id = $1',
      [teammateId],
    );
    await options.app
      .get(OrganizationUserService)
      .deleteOne(systemCaller('test: someone leaves'), membership.id);

    expect(
      await query(
        'SELECT 1 FROM team_user_integration WHERE user_integration_id = $1',
        [theirs],
      ),
    ).toEqual([]);
  });
});
