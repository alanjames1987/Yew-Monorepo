import { default as request } from 'supertest';

import { OrganizationService } from '../../../src/v1/organization/organization.service';
import { App } from '../../util/app.module';

import { createUserAndSessionCookie, userMock } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';
import { inOrganization } from '../../util/in-organization';
import { addMember } from '../../util/membership';
import {
  OrganizationUserAlreadyExistsError,
  OrganizationUserInvalidError,
} from '../../../src/v1/organization-user/organization-user.error';

// organization, organization-user, team and team-user together: none of them
// means anything without the others (Trello j6DdErcE).
describe('Organizations and teams (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  // seeded straight into the table, so in no organization
  let user: any;
  let cookie: string;

  // Like a browser tab (Trello ejNdM3Ei): a request runs in the
  // organization it names, in the address or the body, and one naming none
  // runs in the last one named. Each test starts in none.
  let current: string | undefined;
  const http = (method: string, path: string, body?: object) => {
    const moved = inOrganization(`/v1/${path}`, body);
    const named = /[?&]organizationId=([^&]+)/.exec(moved.path)?.[1];
    if (named) {
      current = named;
    }
    const url =
      named || !current
        ? moved.path
        : `${moved.path}${moved.path.includes('?') ? '&' : '?'}organizationId=${current}`;
    return (request(options.app.getHttpServer()) as any)
      [method](url)
      .set('Cookie', cookie)
      .send(moved.body);
  };

  const create = async (path: string, body: object) =>
    (await http('post', path, body).expect(201)).body.result;

  const list = async (path: string) =>
    (await http('get', path).expect(200)).body.results;

  // Into the default organization and its Main team, as the test
  // repositories put every account
  const createUser = async (email = 'new@test.com') => {
    return options.REPOSITORIES.user.save(
      options.REPOSITORIES.user.create({
        name: 'New',
        email,
        password: 'password',
      }),
    );
  };

  const mainTeamOf = async (organizationId: string) =>
    (await list(`team?organizationId=${organizationId}`)).find(
      (team: any) => team.isDefault,
    );

  beforeAll(async () => {
    options = await App.init();
    await App.clearDatabase();
  });

  beforeEach(async () => {
    current = undefined;
    ({ user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    }));
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.close();
  });

  describe('new accounts', () => {
    it('all join one default organization and its Main team', async () => {
      const first = await createUser('first@test.com');
      const second = await createUser('second@test.com');

      const organizations = await list('organization');
      expect(organizations).toHaveLength(1);
      expect(organizations[0]).toMatchObject({
        name: 'Default',
        isDefault: true,
      });

      const team = await mainTeamOf(organizations[0].id);
      expect(team.name).toBe('Main');

      // The signed-in account joined when it was created, like every account
      const expected = [user.id, first.id, second.id].sort();
      const members = await list('organization-user');
      const teamMembers = await list(`team-user?teamId=${team.id}`);
      expect(members.map((m: any) => m.userId).sort()).toEqual(expected);
      expect(teamMembers.map((m: any) => m.userId).sort()).toEqual(expected);
    });

    it('join it after it was renamed and others were created', async () => {
      await createUser('first@test.com');
      const [organization] = await list('organization');
      await http('patch', `organization/${organization.id}`, {
        name: 'Renamed',
      }).expect(200);
      await create('organization', { name: 'Other' });

      const second = await createUser('second@test.com');

      const memberships = await list(
        `organization-user?userId=${second.id}&organizationId=${organization.id}`,
      );
      expect(memberships).toHaveLength(1);
      expect(memberships[0].organizationId).toBe(organization.id);
    });

    it('created at the same time share one default organization', async () => {
      await Promise.all(
        [1, 2, 3, 4].map((n) => createUser(`parallel${n}@test.com`)),
      );

      expect(await list('organization')).toHaveLength(1);
      // the four new accounts and the signed-in one, all on Main
      expect(await list('organization-user')).toHaveLength(5);
      expect(await list('team-user')).toHaveLength(5);
    });

    it('the first account to sign up owns the first organization', async () => {
      await App.clearDatabase();

      // One step: the account, its organization, and a login
      const first = await request(options.app.getHttpServer())
        .post('/v1/user/sign-up')
        .send({ ...userMock.user, organizationName: 'Acme' })
        .expect(201);
      cookie = first.headers['set-cookie'][0];

      // on Main; owning it is what makes them an admin
      expect(await list('organization')).toHaveLength(1);
      expect(await list('team-user')).toHaveLength(1);
    });
  });

  describe('deleted accounts', () => {
    it('leave every organization and team', async () => {
      // Not the owner of either organization (the owner can't delete their
      // account), but in both
      const a = await create('organization', { name: 'A' });
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await addMember(options, a.id, other.user.id);
      // the default organization's Main, and A's Main; a list only shows
      // the organization the request runs in (Trello ejNdM3Ei)
      expect(
        await list(`team-user?userId=${other.user.id}&organizationId=${a.id}`),
      ).toHaveLength(1);
      const [{ teams }] = await options.dataSource.query(
        'SELECT count(*) AS teams FROM team_user WHERE user_id = $1',
        [other.user.id],
      );
      expect(Number(teams)).toBe(2);

      await request(options.app.getHttpServer())
        .delete(`/v1/user/${other.user.id}?organizationId=${a.id}`)
        .set('Cookie', other.cookie)
        .expect(204);

      const [{ count }] = await options.dataSource.query(
        `SELECT (SELECT count(*) FROM organization_user WHERE user_id = $1) + (SELECT count(*) FROM team_user WHERE user_id = $1) AS count`,
        [other.user.id],
      );
      expect(Number(count)).toBe(0);
    });

    it('are refused while they own an organization', async () => {
      const res = await http('delete', `user/${user.id}`).expect(409);
      expect(res.body.code).toBe('ORGANIZATION_OWNER');
    });

    it("can't be added to an organization", async () => {
      const organization = await create('organization', { name: 'A' });
      const other = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create(userMock.user2),
      );
      await options.REPOSITORIES.user.softRemove(other);

      await expect(
        addMember(options, organization.id, other.id),
      ).rejects.toBeInstanceOf(OrganizationUserInvalidError);
    });
  });

  describe('organization', () => {
    it('creating one adds its Main team, with the creator on both', async () => {
      const organization = await create('organization', { name: ' Acme ' });
      expect(organization).toMatchObject({
        name: 'Acme',
        isDefault: false,
        ownerUserId: user.id,
      });

      const team = await mainTeamOf(organization.id);
      const members = await list(
        `organization-user?organizationId=${organization.id}`,
      );
      const teamMembers = await list(`team-user?teamId=${team.id}`);
      expect(members.map((m: any) => m.userId)).toEqual([user.id]);
      expect(teamMembers.map((m: any) => m.userId)).toEqual([user.id]);
    });

    it('makes the creator its owner, which holds *, and no Admins team', async () => {
      const organization = await create('organization', { name: 'Acme' });
      expect(organization.ownerUserId).toBe(user.id);

      const teams = await list(`team?organizationId=${organization.id}`);
      expect(teams.map((team: any) => team.name)).toEqual(['Main']);

      const grants = await http(
        'get',
        `organization-grant?organizationId=${organization.id}&userId=${user.id}`,
      ).expect(200);
      expect(grants.body.isOwner).toBe(true);
    });

    it('reads and renames one', async () => {
      const { id } = await create('organization', { name: 'A' });

      const updated = await http('patch', `organization/${id}`, { name: 'B' });
      expect(updated.status).toBe(200);
      expect(updated.body.operation).toBe('organization.updateOne');

      const read = await http('get', `organization/${id}`).expect(200);
      expect(read.body.result.name).toBe('B');
    });

    it("can't be deleted, the default one included", async () => {
      await createUser();
      const organization = await create('organization', { name: 'A' });
      const [defaultOrganization] = (await list('organization')).filter(
        (o: { isDefault: boolean }) => o.isDefault,
      );

      for (const { id } of [organization, defaultOrganization]) {
        await http('delete', `organization/${id}`).expect(404);
        await http('get', `organization/${id}`).expect(200);
      }
    });

    it('rejects a blank name, an unknown id and a malformed id', async () => {
      await http('post', 'organization', { name: '  ' }).expect(400);
      await http('get', `organization/${user.id}`).expect(404);
      await http('get', 'organization/nope').expect(400);
    });

    it("can't be created as the default", async () => {
      await http('post', 'organization', {
        name: 'A',
        isDefault: true,
      }).expect(400);
    });
  });

  describe('ownership', () => {
    it("can't hand over the only organization you own (Trello BKWs6MvD)", async () => {
      const a = await create('organization', { name: 'A' });
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await addMember(options, a.id, other.user.id);

      // The owner still has the default organization, so A can go
      await http('post', `organization/${a.id}/transfer`, {
        ownerUserId: other.user.id,
      }).expect(200);

      // A is the only one the new owner has, so it stays theirs
      const refused = await request(options.app.getHttpServer())
        .post(`/v1/organization/${a.id}/transfer`)
        .set('Cookie', other.cookie)
        .send({ ownerUserId: user.id })
        .expect(409);
      expect(refused.body.code).toBe('LAST_OWNED_ORGANIZATION');
      const [row] = await options.dataSource.query(
        'SELECT owner_user_id FROM organization WHERE id = $1',
        [a.id],
      );
      expect(row.owner_user_id).toBe(other.user.id);
    });

    it('the owner hands it to another member, who can then be the one kept', async () => {
      const a = await create('organization', { name: 'A' });
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await addMember(options, a.id, other.user.id);

      const res = await http('post', `organization/${a.id}/transfer`, {
        ownerUserId: other.user.id,
      }).expect(200);
      expect(res.body.operation).toBe('organization.transferOne');
      expect(res.body.result.ownerUserId).toBe(other.user.id);

      // `*` moved with it: the old owner can't remove anyone any more, the
      // new owner can't be removed, and the new owner can remove the old one
      const memberships = await list(
        `organization-user?organizationId=${a.id}`,
      );
      const mine = memberships.find((m: any) => m.userId === user.id);
      const theirs = memberships.find((m: any) => m.userId === other.user.id);
      // In A the old owner holds only the baseline now
      await http('delete', `organization-user/${theirs.id}`).expect(403);
      await request(options.app.getHttpServer())
        .delete(`/v1/organization-user/${theirs.id}?organizationId=${a.id}`)
        .set('Cookie', other.cookie)
        .expect(409);
      await request(options.app.getHttpServer())
        .delete(`/v1/organization-user/${mine.id}?organizationId=${a.id}`)
        .set('Cookie', other.cookie)
        .expect(204);
    });

    it('only the owner can transfer', async () => {
      const a = await create('organization', { name: 'A' });
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await addMember(options, a.id, other.user.id);

      await request(options.app.getHttpServer())
        .post(`/v1/organization/${a.id}/transfer`)
        .set('Cookie', other.cookie)
        .send({ ownerUserId: other.user.id })
        .expect(403);
    });

    it('can be set from the server for recovery, adding the member if needed', async () => {
      const a = await create('organization', { name: 'A' });
      // in the default organization, not in A
      const rescuer = await createUser();

      // what the organization:set-owner command runs
      const result = await options.app
        .get(OrganizationService)
        .setOwner({ id: a.id, ownerUserId: rescuer.id });

      expect(result.ownerUserId).toBe(rescuer.id);
      const members = await list(`organization-user?organizationId=${a.id}`);
      expect(members.map((m: any) => m.userId).sort()).toEqual(
        [user.id, rescuer.id].sort(),
      );
      const team = await mainTeamOf(a.id);
      expect(
        await list(`team-user?teamId=${team.id}&userId=${rescuer.id}`),
      ).toHaveLength(1);
    });

    it('only to a member', async () => {
      const a = await create('organization', { name: 'A' });
      // in the default organization, not in A
      const outsider = await createUser();

      await http('post', `organization/${a.id}/transfer`, {
        ownerUserId: outsider.id,
      }).expect(422);
      await http('post', `organization/${user.id}/transfer`, {
        ownerUserId: outsider.id,
      }).expect(404);
    });
  });

  describe('organization-user', () => {
    it('adding someone puts them on the Main team too', async () => {
      const organization = await create('organization', { name: 'A' });
      const other = await createUser();

      await addMember(options, organization.id, other.id);

      const team = await mainTeamOf(organization.id);
      const onTeam = await list(
        `team-user?teamId=${team.id}&userId=${other.id}`,
      );
      expect(onTeam).toHaveLength(1);

      // the default organization and this one (a list only shows the
      // organization the request runs in, Trello ejNdM3Ei)
      const [{ memberships }] = await options.dataSource.query(
        'SELECT count(*) AS memberships FROM organization_user WHERE user_id = $1',
        [other.id],
      );
      expect(Number(memberships)).toBe(2);
    });

    it('removing someone removes them from its teams only', async () => {
      const a = await create('organization', { name: 'A' });
      const b = await create('organization', { name: 'B' });
      // someone who isn't the owner, in both
      const other = await createUser();
      for (const organizationId of [a.id, b.id]) {
        await addMember(options, organizationId, other.id);
      }
      const [membership] = await list(
        `organization-user?organizationId=${a.id}&userId=${other.id}`,
      );

      await http('delete', `organization-user/${membership.id}`).expect(204);

      expect(
        await list(`team-user?organizationId=${a.id}&userId=${other.id}`),
      ).toHaveLength(0);
      // still on the default organization's Main team and B's
      const [{ teams }] = await options.dataSource.query(
        'SELECT count(*) AS teams FROM team_user WHERE user_id = $1',
        [other.id],
      );
      expect(Number(teams)).toBe(2);
    });

    it("can't remove the owner", async () => {
      const a = await create('organization', { name: 'A' });
      // someone else is in it too, so it isn't about being the last one
      const other = await createUser();
      await addMember(options, a.id, other.id);
      const [membership] = await list(
        `organization-user?organizationId=${a.id}&userId=${user.id}`,
      );

      const res = await http(
        'delete',
        `organization-user/${membership.id}`,
      ).expect(409);
      expect(res.body.code).toBe('ORGANIZATION_OWNER');
      expect(
        await list(`organization-user?organizationId=${a.id}`),
      ).toHaveLength(2);
    });

    it('rejects a duplicate', async () => {
      const organization = await create('organization', { name: 'A' });

      await expect(
        addMember(options, organization.id, user.id),
      ).rejects.toBeInstanceOf(OrganizationUserAlreadyExistsError);
    });
  });

  describe('team', () => {
    it('creates, renames and deletes one', async () => {
      const organization = await create('organization', { name: 'A' });
      const team = await create('team', {
        organizationId: organization.id,
        name: 'T',
      });
      expect(team.isDefault).toBe(false);

      const updated = await http('patch', `team/${team.id}`, { name: 'U' });
      expect(updated.body.result.name).toBe('U');

      await http('delete', `team/${team.id}`).expect(204);
      await http('get', `team/${team.id}`).expect(404);
    });

    it("can't be moved to another organization", async () => {
      const a = await create('organization', { name: 'A' });
      const b = await create('organization', { name: 'B' });
      const team = await create('team', { organizationId: a.id, name: 'T' });

      // Naming B runs the request in B, where A's team isn't found
      await http('patch', `team/${team.id}`, {
        name: 'T',
        organizationId: b.id,
      }).expect(404);
      // And organizationId isn't a field of a team to change
      await (request(options.app.getHttpServer()) as any)
        .patch(`/v1/team/${team.id}?organizationId=${a.id}`)
        .set('Cookie', cookie)
        .send({ name: 'T', organizationId: b.id })
        .expect(400);
    });

    it("the Main team can't be deleted, even after a rename", async () => {
      const organization = await create('organization', { name: 'A' });
      const team = await mainTeamOf(organization.id);
      await http('patch', `team/${team.id}`, { name: 'Everyone' }).expect(200);

      await http('delete', `team/${team.id}`).expect(409);
    });

    it('rejects an unknown organization', async () => {
      await http('post', 'team', {
        organizationId: user.id,
        name: 'T',
        // an unknown organization looks the same as one you can't reach
      }).expect(403);
    });
  });

  describe('team-user', () => {
    it('adds and removes someone, and leaves their membership alone', async () => {
      const organization = await create('organization', { name: 'A' });
      const team = await create('team', {
        organizationId: organization.id,
        name: 'T',
      });

      const body = { teamId: team.id, userId: user.id };
      const member = await create('team-user', body);
      expect(member.organizationId).toBe(organization.id);
      await http('post', 'team-user', body).expect(409);

      await http('delete', `team-user/${member.id}`).expect(204);
      expect(await list(`team-user?teamId=${team.id}`)).toHaveLength(0);
      // still in the default organization and A
      expect(await list('organization')).toHaveLength(2);
    });

    it("rejects someone who isn't in the organization, and an unknown team", async () => {
      const organization = await create('organization', { name: 'A' });
      const other = await createUser();
      const team = await mainTeamOf(organization.id);

      await http('post', 'team-user', {
        teamId: team.id,
        userId: other.id,
      }).expect(422);
      await http('post', 'team-user', {
        teamId: other.id,
        userId: user.id,
      }).expect(404);
    });
  });

  it('every route requires being logged in', async () => {
    for (const path of [
      'organization',
      'organization-user',
      'team',
      'team-user',
    ]) {
      await request(options.app.getHttpServer()).get(`/v1/${path}`).expect(403);
    }
  });
});
