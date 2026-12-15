import { DataSource } from 'typeorm';

// Test users hold `*` in the default organization (see app.module.ts). This
// makes one a plain member instead: no grants, so only the baseline every
// member holds is left (MEMBER_PERMISSIONS): everything for themselves,
// nothing for anyone else (Trello pdbQfza6). The organization's owner always
// holds `*`, so it can't be done to them.
export async function asMember(
  dataSource: DataSource,
  userId: string,
): Promise<void> {
  const [owner] = await dataSource.query(
    'SELECT 1 FROM organization WHERE owner_user_id = $1',
    [userId],
  );
  if (owner) {
    throw new Error(
      `asMember: ${userId} owns an organization, so always holds * there`,
    );
  }
  await dataSource.query('DELETE FROM organization_grant WHERE user_id = $1', [
    userId,
  ]);
}

// Leaves someone holding the baseline plus exactly these permissions in the
// default organization
export async function onlyPermissions(
  dataSource: DataSource,
  userId: string,
  permissions: string[],
): Promise<void> {
  await asMember(dataSource, userId);
  for (const permission of permissions) {
    await dataSource.query(
      `INSERT INTO organization_grant (organization_id, user_id, permission)
       SELECT id, $1, $2 FROM organization WHERE is_default`,
      [userId, permission],
    );
  }
}

// Its owner shares an integration with the default organization's Main
// team, which every test account is on, so they can all read it (Trello
// pdbQfza6): nothing of someone's integration shows otherwise.
export async function shareWithMain(
  dataSource: DataSource,
  userIntegrationId: string,
): Promise<void> {
  await dataSource.query(
    `INSERT INTO team_user_integration (team_id, user_integration_id)
     SELECT team.id, $1 FROM team
     JOIN organization ON organization.id = team.organization_id
     WHERE organization.is_default AND team.is_default
     ON CONFLICT DO NOTHING`,
    [userIntegrationId],
  );
}
