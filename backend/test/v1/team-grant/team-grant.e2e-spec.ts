import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { asMember } from '../../util/as-member';
import { MEMBER_PERMISSIONS } from '../../../src/v1/permission/permission.list';

// Permissions belong to teams (Trello 8rgMr2wW): GET and PUT /v1/team-grant,
// and the rule that someone in every organization can do everything.
describe('Team permissions (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let adminCookie: string;
  let adminId: string;
  let memberCookie: string;
  let memberId: string;
  let organizationId: string;
  let mainTeamId: string;
  let adminsTeamId: string;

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

    const [team] = await options.dataSource.query(
      `SELECT team.id, team.organization_id FROM team
       JOIN organization ON organization.id = team.organization_id
       WHERE organization.is_default AND team.is_default`,
    );
    mainTeamId = team.id;
    organizationId = team.organization_id;
    const [admins] = await options.dataSource.query(
      `SELECT team_id AS id FROM team_grant WHERE permission = '*'`,
    );
    adminsTeamId = admins.id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  const server = () => app.getHttpServer();

  function setPermissions(
    cookie: string,
    teamId: string,
    permissions: string[],
  ) {
    return request(server())
      .put('/v1/team-grant')
      .set('Cookie', cookie)
      .send({ teamId, permissions });
  }

  it("lists a team's permissions, and every permission there is", async () => {
    const response = await request(server())
      .get('/v1/team-grant')
      .query({ teamId: mainTeamId })
      .set('Cookie', adminCookie)
      .expect(200);

    // The Main team starts with "use Yew Search for yourself"
    expect(response.body.results.sort()).toEqual(
      [...MEMBER_PERMISSIONS].sort(),
    );
    expect(response.body.available).toContain('*');
  });

  it('everyone on a team gets what the team holds', async () => {
    // The member can't list members' API keys of others yet, but can list
    // teams; take team listing away from Main and they can't
    await request(server())
      .get('/v1/team')
      .set('Cookie', memberCookie)
      .expect(200);

    const without = MEMBER_PERMISSIONS.filter((p) => p !== 'team.readMany');
    const response = await setPermissions(
      adminCookie,
      mainTeamId,
      without,
    ).expect(200);
    expect(response.body.results).not.toContain('team.readMany');

    await request(server())
      .get('/v1/team')
      .set('Cookie', memberCookie)
      .expect(403);
  });

  it("refuses someone who can't manage permissions", async () => {
    await request(server())
      .get('/v1/team-grant')
      .query({ teamId: mainTeamId })
      .set('Cookie', memberCookie)
      .expect(403);
    await setPermissions(memberCookie, mainTeamId, ['*']).expect(403);
  });

  it('refuses unknown permissions', async () => {
    await setPermissions(adminCookie, mainTeamId, ['nothing.likeThis']).expect(
      400,
    );
  });

  describe('someone must be able to do everything', () => {
    it("won't take * away from the only team that has it", async () => {
      await setPermissions(adminCookie, adminsTeamId, []).expect(422);
    });

    it("won't remove the last person from the Admins team", async () => {
      const [row] = await options.dataSource.query(
        'SELECT id FROM team_user WHERE team_id = $1 AND user_id = $2',
        [adminsTeamId, adminId],
      );
      await request(server())
        .delete(`/v1/team-user/${row.id}`)
        .set('Cookie', adminCookie)
        .expect(422);
    });

    it("won't remove the last admin from the organization", async () => {
      const [row] = await options.dataSource.query(
        'SELECT id FROM organization_user WHERE organization_id = $1 AND user_id = $2',
        [organizationId, adminId],
      );
      // Not the owner, so only the admin rule stops it
      await options.dataSource.query(
        'UPDATE organization SET owner_user_id = $1 WHERE id = $2',
        [memberId, organizationId],
      );
      await request(server())
        .delete(`/v1/organization-user/${row.id}`)
        .set('Cookie', adminCookie)
        .expect(422);
    });

    it('allows it once someone else can do everything', async () => {
      await options.dataSource.query(
        `INSERT INTO team_user (organization_id, team_id, user_id)
         VALUES ($1, $2, $3)`,
        [organizationId, adminsTeamId, memberId],
      );
      const [row] = await options.dataSource.query(
        'SELECT id FROM team_user WHERE team_id = $1 AND user_id = $2',
        [adminsTeamId, adminId],
      );
      await request(server())
        .delete(`/v1/team-user/${row.id}`)
        .set('Cookie', adminCookie)
        .expect(204);
    });
  });
});
