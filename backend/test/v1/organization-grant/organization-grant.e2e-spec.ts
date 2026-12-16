import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { asMember, onlyPermissions } from '../../util/as-member';
import { MEMBER_PERMISSIONS } from '../../../src/v1/permission/permission.list';

// Permissions belong to a person in an organization (Trello pdbQfza6): GET
// and PUT /v1/organization-grant, the baseline every member holds, the
// owner's `*`, and grants kept as history when taken away.
describe('Organization permissions (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  // Created first, so owns the default organization
  let ownerCookie: string;
  let ownerId: string;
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
    const owner = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    ownerCookie = owner.cookie;
    ownerId = owner.user.id;
    const member = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    memberCookie = member.cookie;
    memberId = member.user.id;
    await asMember(options.dataSource, memberId);

    const [organization] = await options.dataSource.query(
      'SELECT id FROM organization WHERE is_default',
    );
    organizationId = organization.id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  const server = () => app.getHttpServer();

  function read(cookie: string, userId: string) {
    return request(server())
      .get('/v1/organization-grant')
      .query({ organizationId, userId })
      .set('Cookie', cookie);
  }

  function setPermissions(
    cookie: string,
    userId: string,
    permissions: string[],
  ) {
    return request(server())
      .put('/v1/organization-grant')
      .set('Cookie', cookie)
      .send({ organizationId, userId, permissions });
  }

  it("lists someone's grants, the baseline and every permission", async () => {
    const response = await read(ownerCookie, memberId).expect(200);
    expect(response.body.results).toEqual([]);
    expect(response.body.isOwner).toBe(false);
    expect(response.body.baseline.sort()).toEqual(
      [...MEMBER_PERMISSIONS].sort(),
    );
    expect(response.body.available).toContain('*');
    expect(response.body.available).toContain('organizationGrant.updateMany');
  });

  it('a member holds the baseline with no grants at all', async () => {
    await request(server())
      .get('/v1/team')
      .set('Cookie', memberCookie)
      .expect(200);
    const me = await request(server())
      .get('/v1/user/me')
      .set('Cookie', memberCookie)
      .expect(200);
    expect(me.body.permissions.sort()).toEqual([...MEMBER_PERMISSIONS].sort());
  });

  it('the owner always holds *, and their grants cannot change', async () => {
    const me = await request(server())
      .get('/v1/user/me')
      .set('Cookie', ownerCookie)
      .expect(200);
    expect(me.body.permissions).toContain('*');

    const response = await read(ownerCookie, ownerId).expect(200);
    expect(response.body.isOwner).toBe(true);
    await setPermissions(ownerCookie, ownerId, []).expect(409);
  });

  it('a grant works at once, and taking it away keeps it as history', async () => {
    await read(memberCookie, memberId).expect(403);

    const given = await setPermissions(ownerCookie, memberId, [
      'organizationGrant.readMany',
    ]).expect(200);
    expect(given.body.results).toEqual(['organizationGrant.readMany']);
    await read(memberCookie, memberId).expect(200);

    await setPermissions(ownerCookie, memberId, []).expect(200);
    await read(memberCookie, memberId).expect(403);

    const rows = await options.dataSource.query(
      `SELECT permission, created_by_user_id, deleted_at, deleted_by_user_id
       FROM organization_grant WHERE user_id = $1`,
      [memberId],
    );
    expect(rows).toEqual([
      {
        permission: 'organizationGrant.readMany',
        created_by_user_id: ownerId,
        deleted_at: expect.any(Date),
        deleted_by_user_id: ownerId,
      },
    ]);
  });

  it('giving it again adds a new row, so the history shows both', async () => {
    await setPermissions(ownerCookie, memberId, ['team.createOne']).expect(200);
    await setPermissions(ownerCookie, memberId, []).expect(200);
    await setPermissions(ownerCookie, memberId, ['team.createOne']).expect(200);
    const [{ count }] = await options.dataSource.query(
      'SELECT count(*)::int AS count FROM organization_grant WHERE user_id = $1',
      [memberId],
    );
    expect(count).toBe(2);
  });

  it('ignores baseline permissions: every member holds them already', async () => {
    const response = await setPermissions(ownerCookie, memberId, [
      'team.readMany',
      'team.createOne',
    ]).expect(200);
    expect(response.body.results).toEqual(['team.createOne']);
  });

  it("refuses someone who can't manage permissions", async () => {
    await read(memberCookie, ownerId).expect(403);
    await setPermissions(memberCookie, memberId, ['*']).expect(403);
  });

  it('refuses unknown permissions', async () => {
    await setPermissions(ownerCookie, memberId, ['nothing.likeThis']).expect(
      400,
    );
  });

  it("says not found for someone who isn't in the organization", async () => {
    await read(ownerCookie, '00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('removing someone from the organization ends their grants', async () => {
    await setPermissions(ownerCookie, memberId, ['team.createOne']).expect(200);
    const [row] = await options.dataSource.query(
      'SELECT id FROM organization_user WHERE organization_id = $1 AND user_id = $2',
      [organizationId, memberId],
    );
    await request(server())
      .delete(`/v1/organization-user/${row.id}`)
      .set('Cookie', ownerCookie)
      .expect(204);
    const [grant] = await options.dataSource.query(
      'SELECT deleted_at, deleted_by_user_id FROM organization_grant WHERE user_id = $1',
      [memberId],
    );
    expect(grant).toEqual({
      deleted_at: expect.any(Date),
      deleted_by_user_id: ownerId,
    });
  });

  // Who may change whose permissions (Trello FE0TfPQU)
  describe('limits on changing permissions', () => {
    // A third person, so an admin who isn't the owner has someone to edit
    let adminCookie: string;
    let adminId: string;

    beforeEach(async () => {
      const admin = await createUserAndSessionCookie({
        options,
        user: { name: 'admin', email: 'admin@test.com', password: 'password' },
      });
      adminCookie = admin.cookie;
      adminId = admin.user.id;
    });

    const grantsOf = async (userId: string) =>
      (
        await options.dataSource.query(
          `SELECT permission FROM organization_grant
           WHERE user_id = $1 AND deleted_at IS NULL ORDER BY permission`,
          [userId],
        )
      ).map((row: { permission: string }) => row.permission);

    it('nobody can change their own permissions, not even with *', async () => {
      await onlyPermissions(options.dataSource, adminId, ['*']);
      const response = await setPermissions(adminCookie, adminId, []).expect(
        403,
      );
      expect(response.body.code).toBe('GRANT_SELF');
      expect(await grantsOf(adminId)).toEqual(['*']);
    });

    it("someone who can change permissions can't make themselves an admin", async () => {
      await onlyPermissions(options.dataSource, adminId, [
        'organizationGrant.readMany',
        'organizationGrant.updateMany',
      ]);
      const response = await setPermissions(adminCookie, adminId, [
        '*',
        'organizationGrant.readMany',
        'organizationGrant.updateMany',
      ]).expect(403);
      expect(response.body.code).toBe('GRANT_SELF');
    });

    it("can't give someone a permission they don't hold, and nothing is saved", async () => {
      await onlyPermissions(options.dataSource, adminId, [
        'organizationGrant.updateMany',
        'team.createOne',
      ]);
      const response = await setPermissions(adminCookie, memberId, [
        'team.createOne',
        'user.readMany.others',
        '*',
      ]).expect(403);
      expect(response.body.code).toBe('GRANT_NOT_HELD');
      expect(response.body.permissions).toEqual(['*', 'user.readMany.others']);
      expect(await grantsOf(memberId)).toEqual([]);
    });

    it('can give someone a permission they hold', async () => {
      await onlyPermissions(options.dataSource, adminId, [
        'organizationGrant.updateMany',
        'team.createOne',
      ]);
      await setPermissions(adminCookie, memberId, ['team.createOne']).expect(
        200,
      );
      expect(await grantsOf(memberId)).toEqual(['team.createOne']);
    });

    it("can take away what they don't hold, and leave it in place", async () => {
      await onlyPermissions(options.dataSource, adminId, [
        'organizationGrant.updateMany',
        'team.createOne',
      ]);
      await onlyPermissions(options.dataSource, memberId, [
        'apiKey.readMany',
        'user.readMany.others',
      ]);

      // Kept as they are while giving something else
      await setPermissions(adminCookie, memberId, [
        'apiKey.readMany',
        'team.createOne',
        'user.readMany.others',
      ]).expect(200);
      expect(await grantsOf(memberId)).toEqual([
        'apiKey.readMany',
        'team.createOne',
        'user.readMany.others',
      ]);

      // Taken away
      await setPermissions(adminCookie, memberId, ['team.createOne']).expect(
        200,
      );
      expect(await grantsOf(memberId)).toEqual(['team.createOne']);
    });

    it('only someone with * can take * away', async () => {
      await onlyPermissions(options.dataSource, adminId, [
        'organizationGrant.updateMany',
      ]);
      await onlyPermissions(options.dataSource, memberId, ['*']);
      const response = await setPermissions(adminCookie, memberId, []).expect(
        403,
      );
      expect(response.body.code).toBe('GRANT_ADMIN');
      expect(await grantsOf(memberId)).toEqual(['*']);

      await onlyPermissions(options.dataSource, adminId, ['*']);
      await onlyPermissions(options.dataSource, memberId, ['*']);
      await setPermissions(adminCookie, memberId, []).expect(200);
      expect(await grantsOf(memberId)).toEqual([]);
    });

    it('someone with * can give anything, * included', async () => {
      await onlyPermissions(options.dataSource, adminId, ['*']);
      await setPermissions(adminCookie, memberId, [
        '*',
        'user.deleteOne.others',
      ]).expect(200);
      expect(await grantsOf(memberId)).toEqual(['*', 'user.deleteOne.others']);
    });

    it('an API key follows the same limits as its owner', async () => {
      await onlyPermissions(options.dataSource, adminId, [
        'organizationGrant.updateMany',
        'apiKey.createOne',
      ]);
      const key = await request(server())
        .post('/v1/api-key')
        .set('Cookie', adminCookie)
        .send({ name: 'grants' })
        .expect(201);
      const token = key.body.result.key;

      const response = await request(server())
        .put('/v1/organization-grant')
        .set('Authorization', `Bearer ${token}`)
        .send({ organizationId, userId: memberId, permissions: ['*'] })
        .expect(403);
      expect(response.body.code).toBe('GRANT_NOT_HELD');
    });
  });
});
