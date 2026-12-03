import { INestApplication } from '@nestjs/common';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { PERMISSIONS } from '../../../src/v1/permission/permission.list';

// The permission and grant tables (Trello jvDLQgTu). Nothing reads grants
// yet; these check the rules the database keeps on its own.
describe('Permissions and grants (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let userId: string;
  let otherUserId: string;
  let organizationId: string;

  const UNIQUE = '23505';
  const FOREIGN_KEY = '23503';
  const CHECK = '23514';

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
    const me = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    userId = me.user.id;
    const them = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    otherUserId = them.user.id;

    const [membership] = await query(
      'SELECT organization_id FROM organization_user WHERE user_id = $1',
      [userId],
    );
    organizationId = membership.organization_id;

    // Start without the `*` every test user is given
    await query('DELETE FROM "grant"');
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  function query(sql: string, parameters: unknown[] = []) {
    return options.dataSource.query(sql, parameters);
  }

  function grant(values: {
    userId: string;
    organizationId?: string | null;
    teamId?: string | null;
    permission: string;
  }) {
    return query(
      `INSERT INTO "grant" (user_id, organization_id, team_id, permission)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [
        values.userId,
        values.organizationId ?? null,
        values.teamId ?? null,
        values.permission,
      ],
    );
  }

  function failsWith(code: string) {
    return { driverError: expect.objectContaining({ code }) };
  }

  async function createTeam(members: string[]): Promise<string> {
    const [team] = await query(
      `INSERT INTO team (organization_id, name) VALUES ($1, 'Finance')
       RETURNING id`,
      [organizationId],
    );
    for (const member of members) {
      await query(
        `INSERT INTO team_user (organization_id, team_id, user_id)
         VALUES ($1, $2, $3)`,
        [organizationId, team.id, member],
      );
    }
    return team.id;
  }

  it('has exactly the permissions in PERMISSIONS', async () => {
    const rows = await query('SELECT name FROM permission');
    expect(rows.map((row) => row.name).sort()).toEqual([...PERMISSIONS].sort());
  });

  it('writes permissions as resource.action with an optional .others', () => {
    for (const permission of PERMISSIONS) {
      if (permission === '*') {
        continue;
      }
      expect(permission).toMatch(/^[a-z][a-zA-Z]*\.[a-z][a-zA-Z]*(\.others)?$/);
    }
  });

  it('grants a permission in an organization, once', async () => {
    await grant({
      userId,
      organizationId,
      permission: 'embeddingConfig.readMany',
    });

    await expect(
      grant({ userId, organizationId, permission: 'embeddingConfig.readMany' }),
    ).rejects.toMatchObject(failsWith(UNIQUE));
  });

  it('rejects a permission that is not on the list', async () => {
    await expect(
      grant({ userId, organizationId, permission: 'embeddingConfig.readAll' }),
    ).rejects.toMatchObject(failsWith(FOREIGN_KEY));
  });

  it('needs exactly one of organization and team', async () => {
    const teamId = await createTeam([userId]);

    await expect(grant({ userId, permission: '*' })).rejects.toMatchObject(
      failsWith(CHECK),
    );
    await expect(
      grant({ userId, organizationId, teamId, permission: '*' }),
    ).rejects.toMatchObject(failsWith(CHECK));
  });

  it('only grants in an organization the user belongs to', async () => {
    await query('DELETE FROM organization_user WHERE user_id = $1', [
      otherUserId,
    ]);

    await expect(
      grant({ userId: otherUserId, organizationId, permission: '*' }),
    ).rejects.toMatchObject(failsWith(FOREIGN_KEY));
  });

  it('only grants on a team the user is on', async () => {
    const teamId = await createTeam([userId]);

    await grant({ userId, teamId, permission: 'team.readOne' });
    await expect(
      grant({ userId: otherUserId, teamId, permission: 'team.readOne' }),
    ).rejects.toMatchObject(failsWith(FOREIGN_KEY));
  });

  it('removes team grants when someone leaves the team', async () => {
    const teamId = await createTeam([userId]);
    await grant({ userId, teamId, permission: 'team.readOne' });

    await query('DELETE FROM team_user WHERE team_id = $1 AND user_id = $2', [
      teamId,
      userId,
    ]);

    expect(await query('SELECT id FROM "grant"')).toHaveLength(0);
  });

  it('removes all grants when someone leaves the organization', async () => {
    // The other user, since the first one owns the organization and can't
    // leave it
    const teamId = await createTeam([otherUserId]);
    await grant({ userId: otherUserId, organizationId, permission: '*' });
    await grant({ userId: otherUserId, teamId, permission: 'team.readOne' });
    await grant({ userId, organizationId, permission: '*' });

    await query('DELETE FROM organization_user WHERE user_id = $1', [
      otherUserId,
    ]);

    const left = await query('SELECT user_id FROM "grant"');
    expect(left).toEqual([{ user_id: userId }]);
  });

  it('keeps a permission that is still granted from being removed', async () => {
    await grant({ userId, organizationId, permission: 'team.readOne' });

    await expect(
      query(`DELETE FROM permission WHERE name = 'team.readOne'`),
    ).rejects.toMatchObject(failsWith(FOREIGN_KEY));
  });
});
