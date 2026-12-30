import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { onlyPermissions } from '../../util/as-member';

// Invitations: an admin makes a link, the invitee opens it,
// signs up and joins the invitation's organization and team. Yew sends no
// email.
describe('Invitations (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let adminCookie: string;
  let memberCookie: string;
  let memberId: string;
  let organizationId: string;
  let mainTeamId: string;
  let otherTeamId: string;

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

  // Into the organization the request runs in (Trello ejNdM3Ei): the
  // default one, unless the body names another
  function invite(cookie: string, body: Record<string, unknown> = {}) {
    const { organizationId: inOrganization = organizationId, ...rest } = body;
    return request(server())
      .post(`/v1/invitation?organizationId=${inOrganization}`)
      .set('Cookie', cookie)
      .send({
        email: 'new@example.com',
        teamId: otherTeamId,
        ...rest,
      });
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

    const [organization] = await options.dataSource.query(
      'SELECT id FROM organization WHERE is_default',
    );
    organizationId = organization.id;
    const [main] = await options.dataSource.query(
      'SELECT id FROM team WHERE organization_id = $1 AND is_default',
      [organizationId],
    );
    mainTeamId = main.id;
    const [other] = await options.dataSource.query(
      `INSERT INTO team (organization_id, name, is_default)
       VALUES ($1, 'Support', false) RETURNING id`,
      [organizationId],
    );
    otherTeamId = other.id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('signing up from a link', () => {
    it('shows the invitation, signs up, joins the team and signs in', async () => {
      const created = await invite(adminCookie).expect(201);
      const id = created.body.result.id;
      expect(created.body.result).toMatchObject({
        email: 'new@example.com',
        organizationId,
        teamId: otherTeamId,
        teamName: 'Support',
      });

      // No login needed to see it
      const shown = await request(server())
        .get(`/v1/invitation/${id}/sign-up`)
        .expect(200);
      expect(shown.body.result).toEqual({
        id,
        email: 'new@example.com',
        organizationName: expect.any(String),
        teamName: 'Support',
      });

      const signedUp = await request(server())
        .post(`/v1/invitation/${id}/sign-up`)
        .send({ name: 'New Person', password: 'password123' })
        .expect(201);
      const cookie = signedUp.headers['set-cookie'][0];
      const userId = signedUp.body.result.userId;

      // Signed in as the invited email
      const me = await request(server())
        .get('/v1/user/me')
        .set('Cookie', cookie)
        .expect(200);
      expect(me.body.result).toMatchObject({
        id: userId,
        name: 'New Person',
        email: 'new@example.com',
      });

      // In the organization, on Main and the invitation's team
      const teams = await options.dataSource.query(
        'SELECT team_id FROM team_user WHERE user_id = $1',
        [userId],
      );
      expect(teams.map((row) => row.team_id).sort()).toEqual(
        [mainTeamId, otherTeamId].sort(),
      );

      // Used up
      await request(server()).get(`/v1/invitation/${id}/sign-up`).expect(404);
      await request(server())
        .post(`/v1/invitation/${id}/sign-up`)
        .send({ password: 'password123' })
        .expect(404);
    });

    it('an invitation to Main puts them on Main once', async () => {
      const created = await invite(adminCookie, { teamId: mainTeamId }).expect(
        201,
      );
      const signedUp = await request(server())
        .post(`/v1/invitation/${created.body.result.id}/sign-up`)
        .send({ password: 'password123' })
        .expect(201);

      const teams = await options.dataSource.query(
        'SELECT team_id FROM team_user WHERE user_id = $1',
        [signedUp.body.result.userId],
      );
      expect(teams.map((row) => row.team_id)).toEqual([mainTeamId]);
    });

    it('an unknown or malformed id is not found', async () => {
      const unknown = '7f3c9a52-4b1e-4d2a-9c8e-1a2b3c4d5e6f';
      await request(server())
        .get(`/v1/invitation/${unknown}/sign-up`)
        .expect(404);
      await request(server())
        .post(`/v1/invitation/${unknown}/sign-up`)
        .send({ password: 'password123' })
        .expect(404);
      await request(server())
        .get('/v1/invitation/not-a-uuid/sign-up')
        .expect(404);
    });

    it('needs a password of at least 8 characters', async () => {
      const created = await invite(adminCookie).expect(201);
      await request(server())
        .post(`/v1/invitation/${created.body.result.id}/sign-up`)
        .send({ password: 'short' })
        .expect(400);
    });
  });

  describe('creating one', () => {
    it('refuses an email that already has an account', async () => {
      const response = await invite(adminCookie, {
        email: userMock.user2.email,
      }).expect(409);
      expect(response.body.message).toContain('already has an account');
    });

    it('refuses a team that is not in the organization', async () => {
      await invite(adminCookie, {
        teamId: '7f3c9a52-4b1e-4d2a-9c8e-1a2b3c4d5e6f',
      }).expect(404);
    });

    it('needs invitation.create', async () => {
      await onlyPermissions(options.dataSource, memberId, [
        'organizationUser.create',
        'teamUser.create',
      ]);
      await invite(memberCookie).expect(403);
    });

    it('also needs to be able to add people to the organization and team', async () => {
      await onlyPermissions(options.dataSource, memberId, [
        'invitation.create',
      ]);
      await invite(memberCookie).expect(403);
    });

    it('anyone may hold several for the same email', async () => {
      await invite(adminCookie).expect(201);
      await invite(adminCookie).expect(201);
    });
  });

  describe('listing and revoking', () => {
    const INVITER = [
      'invitation.create',
      'invitation.read',
      'invitation.delete',
      'organizationUser.create',
      'teamUser.create',
    ];

    it('the person who made one sees and revokes it', async () => {
      await onlyPermissions(options.dataSource, memberId, INVITER);
      const created = await invite(memberCookie).expect(201);
      const id = created.body.result.id;

      const list = await request(server())
        .get('/v1/invitation')
        .set('Cookie', memberCookie)
        .expect(200);
      expect(list.body.results.map((row) => row.id)).toEqual([id]);
      expect(list.body.results[0].createdByUserId).toBe(memberId);

      await request(server())
        .delete(`/v1/invitation/${id}`)
        .set('Cookie', memberCookie)
        .expect(204);
      await request(server()).get(`/v1/invitation/${id}/sign-up`).expect(404);
    });

    it("without .others, someone else's is not found", async () => {
      const created = await invite(adminCookie).expect(201);
      const id = created.body.result.id;
      await onlyPermissions(options.dataSource, memberId, INVITER);

      const list = await request(server())
        .get('/v1/invitation')
        .set('Cookie', memberCookie)
        .expect(200);
      expect(list.body.results).toEqual([]);

      await request(server())
        .get(`/v1/invitation/${id}`)
        .set('Cookie', memberCookie)
        .expect(404);
      await request(server())
        .delete(`/v1/invitation/${id}`)
        .set('Cookie', memberCookie)
        .expect(404);
    });

    it('invitation.delete.others revokes anyone in the organization', async () => {
      await onlyPermissions(options.dataSource, memberId, INVITER);
      const created = await invite(memberCookie).expect(201);
      const id = created.body.result.id;

      // The admin (`*`) sees it in the list and revokes it
      const list = await request(server())
        .get('/v1/invitation')
        .set('Cookie', adminCookie)
        .expect(200);
      expect(list.body.results.map((row) => row.id)).toContain(id);

      await request(server())
        .delete(`/v1/invitation/${id}`)
        .set('Cookie', adminCookie)
        .expect(204);
    });

    it('a signed-out request to list is refused', async () => {
      await request(server()).get('/v1/invitation').expect(403);
    });
  });
});
