import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { asMember } from '../../util/as-member';

// GET/PUT /v1/grant and POST /v1/grant/preview: seeing and changing other
// people's grants (Trello 8rgMr2wW). Only `*` holders can, and nothing
// stops them giving more than they hold.
describe('Managing grants (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let adminCookie: string;
  let adminId: string;
  let memberCookie: string;
  let memberId: string;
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
    const admin = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    adminCookie = admin.cookie;
    adminId = admin.user.id;
    const member = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    memberCookie = member.cookie;
    memberId = member.user.id;
    await asMember(options.dataSource, memberId);

    const [membership] = await options.dataSource.query(
      'SELECT organization_id FROM organization_user WHERE user_id = $1',
      [adminId],
    );
    organizationId = membership.organization_id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  const server = () => app.getHttpServer();

  function setGrants(cookie: string, userId: string, permissions: string[]) {
    return request(server())
      .put('/v1/grant')
      .set('Cookie', cookie)
      .send({ organizationId, userId, permissions });
  }

  it('lists the grants in an organization, and every permission there is', async () => {
    const response = await request(server())
      .get('/v1/grant')
      .query({ organizationId })
      .set('Cookie', adminCookie)
      .expect(200);

    expect(response.body.available).toContain('userIntegration.readMany');
    expect(response.body.available).toContain('*');
    const memberGrants = response.body.results.filter(
      (grant: { userId: string }) => grant.userId === memberId,
    );
    expect(memberGrants.length).toBeGreaterThan(0);
  });

  it("replaces someone's grants in a place with exactly the list", async () => {
    const response = await setGrants(adminCookie, memberId, [
      'userIntegration.readMany',
      'userIntegration.readMany.others',
    ]).expect(200);

    const mine = response.body.results
      .filter((grant: { userId: string }) => grant.userId === memberId)
      .map((grant: { permission: string }) => grant.permission)
      .sort();
    expect(mine).toEqual([
      'userIntegration.readMany',
      'userIntegration.readMany.others',
    ]);

    // And they take effect: the member now lists everyone's integrations
    await request(server())
      .get('/v1/user-integration')
      .set('Cookie', memberCookie)
      .expect(200);

    // Removing everything leaves nothing
    const emptied = await setGrants(adminCookie, memberId, []).expect(200);
    expect(
      emptied.body.results.filter(
        (grant: { userId: string }) => grant.userId === memberId,
      ),
    ).toEqual([]);
  });

  it('previews who someone would reach, before saving', async () => {
    const own = await request(server())
      .post('/v1/grant/preview')
      .set('Cookie', adminCookie)
      .send({
        organizationId,
        userId: memberId,
        permissions: ['userIntegration.readMany'],
      })
      .expect(201);
    const integrations = (body: any) =>
      body.people.find(
        (item: { key: string }) => item.key === 'userIntegration',
      ).userIds;
    expect(integrations(own.body)).toEqual([memberId]);

    const others = await request(server())
      .post('/v1/grant/preview')
      .set('Cookie', adminCookie)
      .send({
        organizationId,
        userId: memberId,
        permissions: ['userIntegration.readMany.others'],
      })
      .expect(201);
    expect(integrations(others.body).sort()).toEqual(
      [adminId, memberId].sort(),
    );

    // Nothing was saved
    const [{ count }] = await options.dataSource.query(
      `SELECT count(*)::int AS count FROM "grant"
       WHERE user_id = $1 AND permission = 'userIntegration.readMany.others'`,
      [memberId],
    );
    expect(count).toBe(0);
  });

  it("refuses a member, who doesn't hold the grant permissions", async () => {
    await request(server())
      .get('/v1/grant')
      .query({ organizationId })
      .set('Cookie', memberCookie)
      .expect(403);
    await setGrants(memberCookie, memberId, ['*']).expect(403);
  });

  it('refuses unknown permissions, and needs exactly one place', async () => {
    await setGrants(adminCookie, memberId, ['nothing.likeThis']).expect(400);
    await request(server())
      .get('/v1/grant')
      .set('Cookie', adminCookie)
      .expect(400);
  });
});
