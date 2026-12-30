import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { onlyPermissions } from '../../util/as-member';

// Invitations, the only way into an organization (Trello BKWs6MvD): an
// admin makes a link, the invitee opens it, signs up (getting an organization
// of their own) or logs in, and accepts. Nobody joins without saying yes.
// Canknowpy sends no email.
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

  // Logged in, the invitee says yes
  function accept(id: string, cookie: string) {
    return request(server())
      .post(`/v1/invitation/${id}/accept`)
      .set('Cookie', cookie);
  }

  function teamsOf(userId: string): Promise<string[]> {
    return options.dataSource
      .query('SELECT team_id FROM team_user WHERE user_id = $1', [userId])
      .then((rows) => rows.map((row) => row.team_id).sort());
  }

  // An account that's in no organization but its own, as after signing up
  async function outsider(email = 'outside@example.com') {
    const person = await createUserAndSessionCookie({
      options,
      user: { name: 'Outside', email, password: 'password' },
    });
    await options.dataSource.query(
      'DELETE FROM organization_user WHERE user_id = $1',
      [person.user.id],
    );
    return person;
  }

  describe('signing up from a link', () => {
    it('shows the invitation, signs up with an organization of their own, and joins only once they accept', async () => {
      const created = await invite(adminCookie).expect(201);
      const id = created.body.result.id;
      expect(created.body.result).toMatchObject({
        email: 'new@example.com',
        organizationId,
        teamId: otherTeamId,
        teamName: 'Support',
        expiresAt: expect.any(String),
      });
      // A week to use it
      const days =
        (new Date(created.body.result.expiresAt).getTime() - Date.now()) /
        86_400_000;
      expect(days).toBeGreaterThan(6.9);
      expect(days).toBeLessThanOrEqual(7);

      // No login needed to see it
      const shown = await request(server())
        .get(`/v1/invitation/${id}/sign-up`)
        .expect(200);
      expect(shown.body.result).toEqual({
        id,
        email: 'new@example.com',
        organizationName: expect.any(String),
        teamName: 'Support',
        createdByName: userMock.user.name,
        expiresAt: created.body.result.expiresAt,
        hasAccount: false,
      });

      const signedUp = await request(server())
        .post(`/v1/invitation/${id}/sign-up`)
        .send({ name: 'New Person', password: 'password123' })
        .expect(201);
      const cookie = signedUp.headers['set-cookie'][0];
      const { userId, organizationId: ownId } = signedUp.body.result;

      // Logged in as the invited email
      const me = await request(server())
        .get('/v1/user/me')
        .set('Cookie', cookie)
        .expect(200);
      expect(me.body.result).toMatchObject({
        id: userId,
        name: 'New Person',
        email: 'new@example.com',
      });

      // Owning an organization called Personal, and not in the inviting one
      const [own] = await options.dataSource.query(
        'SELECT name, owner_user_id, is_default FROM organization WHERE id = $1',
        [ownId],
      );
      expect(own).toEqual({
        name: 'Personal',
        owner_user_id: userId,
        is_default: false,
      });
      const memberships = await options.dataSource.query(
        'SELECT organization_id FROM organization_user WHERE user_id = $1',
        [userId],
      );
      expect(memberships.map((row) => row.organization_id)).toEqual([ownId]);

      // The link still works, now saying there's an account
      const again = await request(server())
        .get(`/v1/invitation/${id}/sign-up`)
        .expect(200);
      expect(again.body.result.hasAccount).toBe(true);
      await request(server())
        .post(`/v1/invitation/${id}/sign-up`)
        .send({ password: 'password123' })
        .expect(409);

      // Yes: in the organization, on Main and the invitation's team
      const accepted = await accept(id, cookie).expect(201);
      expect(accepted.body.result).toEqual({
        organizationId,
        teamId: otherTeamId,
      });
      const [main] = await options.dataSource.query(
        'SELECT id FROM team WHERE organization_id = $1 AND is_default',
        [ownId],
      );
      expect(await teamsOf(userId)).toEqual(
        [main.id, mainTeamId, otherTeamId].sort(),
      );

      // Used up
      await request(server()).get(`/v1/invitation/${id}/sign-up`).expect(404);
      await accept(id, cookie).expect(404);
    });

    it('names the new organization when asked', async () => {
      const created = await invite(adminCookie).expect(201);
      const signedUp = await request(server())
        .post(`/v1/invitation/${created.body.result.id}/sign-up`)
        .send({ password: 'password123', organizationName: '  Home  ' })
        .expect(201);
      const [own] = await options.dataSource.query(
        'SELECT name FROM organization WHERE id = $1',
        [signedUp.body.result.organizationId],
      );
      expect(own.name).toBe('Home');
    });

    it('an invitation to Main puts them on Main once', async () => {
      const created = await invite(adminCookie, { teamId: mainTeamId }).expect(
        201,
      );
      const signedUp = await request(server())
        .post(`/v1/invitation/${created.body.result.id}/sign-up`)
        .send({ password: 'password123' })
        .expect(201);
      await accept(
        created.body.result.id,
        signedUp.headers['set-cookie'][0],
      ).expect(201);

      const inDefault = await options.dataSource.query(
        'SELECT team_id FROM team_user WHERE user_id = $1 AND organization_id = $2',
        [signedUp.body.result.userId, organizationId],
      );
      expect(inDefault.map((row) => row.team_id)).toEqual([mainTeamId]);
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

  describe('someone who already has an account', () => {
    it('logs in and accepts: in the organization and its team, the link used up', async () => {
      const person = await outsider();
      const created = await invite(adminCookie, {
        email: 'outside@example.com',
      }).expect(201);
      const id = created.body.result.id;

      const shown = await request(server())
        .get(`/v1/invitation/${id}/sign-up`)
        .expect(200);
      expect(shown.body.result.hasAccount).toBe(true);
      // Not signing up a second time
      await request(server())
        .post(`/v1/invitation/${id}/sign-up`)
        .send({ password: 'password123' })
        .expect(409);

      await accept(id, person.cookie).expect(201);
      expect(await teamsOf(person.user.id)).toEqual(
        [mainTeamId, otherTeamId].sort(),
      );
      await request(server()).get(`/v1/invitation/${id}/sign-up`).expect(404);
    });

    it('accepting needs a login', async () => {
      const created = await invite(adminCookie).expect(201);
      await request(server())
        .post(`/v1/invitation/${created.body.result.id}/accept`)
        .expect(403);
    });

    it("only the invited email can accept or decline, and the link survives someone else's try", async () => {
      await outsider();
      const someoneElse = await outsider('else@example.com');
      const created = await invite(adminCookie, {
        email: 'outside@example.com',
      }).expect(201);
      const id = created.body.result.id;

      const refused = await accept(id, someoneElse.cookie).expect(403);
      expect(refused.body.code).toBe('INVITATION_EMAIL_MISMATCH');
      await request(server())
        .post(`/v1/invitation/${id}/decline`)
        .set('Cookie', someoneElse.cookie)
        .expect(403);
      expect(await teamsOf(someoneElse.user.id)).toEqual([]);
      await request(server()).get(`/v1/invitation/${id}/sign-up`).expect(200);
    });

    it('declining uses the link up and joins nothing', async () => {
      const person = await outsider();
      const created = await invite(adminCookie, {
        email: 'outside@example.com',
      }).expect(201);
      const id = created.body.result.id;

      await request(server())
        .post(`/v1/invitation/${id}/decline`)
        .set('Cookie', person.cookie)
        .expect(204);
      expect(await teamsOf(person.user.id)).toEqual([]);
      await request(server()).get(`/v1/invitation/${id}/sign-up`).expect(404);
      await accept(id, person.cookie).expect(404);
    });

    it('an expired link is gone for reading, signing up and accepting, but can be declined', async () => {
      const person = await outsider();
      const created = await invite(adminCookie, {
        email: 'outside@example.com',
      }).expect(201);
      const id = created.body.result.id;
      await options.dataSource.query(
        "UPDATE invitation SET expires_at = now() - interval '1 minute' WHERE id = $1",
        [id],
      );

      const shown = await request(server())
        .get(`/v1/invitation/${id}/sign-up`)
        .expect(410);
      expect(shown.body.code).toBe('INVITATION_EXPIRED');
      await request(server())
        .post(`/v1/invitation/${id}/sign-up`)
        .send({ password: 'password123' })
        .expect(410);
      await accept(id, person.cookie).expect(410);
      expect(await teamsOf(person.user.id)).toEqual([]);

      await request(server())
        .post(`/v1/invitation/${id}/decline`)
        .set('Cookie', person.cookie)
        .expect(204);
    });

    it('someone who joined meanwhile is told so, and the link stays', async () => {
      const person = await outsider();
      const first = await invite(adminCookie, {
        email: 'outside@example.com',
      }).expect(201);
      const second = await invite(adminCookie, {
        email: 'outside@example.com',
      }).expect(201);

      await accept(first.body.result.id, person.cookie).expect(201);
      const refused = await accept(second.body.result.id, person.cookie).expect(
        409,
      );
      expect(refused.body.code).toBe('ALREADY_MEMBER');
    });
  });

  describe('creating one', () => {
    it('refuses someone already in the organization', async () => {
      const response = await invite(adminCookie, {
        email: userMock.user2.email,
      }).expect(409);
      expect(response.body.code).toBe('ALREADY_MEMBER');
      expect(response.body.message).toContain('already in this organization');
    });

    it('invites an account that is in a different organization', async () => {
      await outsider();
      await invite(adminCookie, { email: 'outside@example.com' }).expect(201);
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
