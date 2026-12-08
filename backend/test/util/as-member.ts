import { DataSource } from 'typeorm';

// Test users are on the default organization's Admins team (see
// app.module.ts), which holds `*`. This makes one a plain member instead:
// off every team holding `*`, so only the Main team's member permissions
// are left: everything for themselves, nothing for anyone else (Trello
// 8rgMr2wW).
export async function asMember(
  dataSource: DataSource,
  userId: string,
): Promise<void> {
  await dataSource.query(
    `DELETE FROM team_user
     WHERE user_id = $1
       AND team_id IN (SELECT team_id FROM team_grant WHERE permission = '*')`,
    [userId],
  );
}

// Leaves someone on exactly one team in the default organization, holding
// exactly these permissions. Off Main and Admins, so they hold nothing else.
export async function onlyPermissions(
  dataSource: DataSource,
  userId: string,
  permissions: string[],
): Promise<void> {
  await dataSource.transaction(async (manager) => {
    await manager.query('DELETE FROM team_user WHERE user_id = $1', [userId]);
    const [team] = await manager.query(
      `INSERT INTO team (organization_id, name, is_default)
       SELECT id, 'Only ' || $1, false FROM organization WHERE is_default
       RETURNING id, organization_id`,
      [userId.slice(0, 8)],
    );
    await manager.query(
      `INSERT INTO team_user (organization_id, team_id, user_id)
       VALUES ($1, $2, $3)`,
      [team.organization_id, team.id, userId],
    );
    for (const permission of permissions) {
      await manager.query(
        'INSERT INTO team_grant (team_id, permission) VALUES ($1, $2)',
        [team.id, permission],
      );
    }
  });
}

// Its owner shares an integration with the default organization's admins
// team, the one test accounts are on, so their `.others` permissions reach
// it (Trello 8rgMr2wW): nothing of someone's integration shows otherwise.
export async function shareWithAdmins(
  dataSource: DataSource,
  userIntegrationId: string,
): Promise<void> {
  await dataSource.query(
    `INSERT INTO team_user_integration (team_id, user_integration_id)
     SELECT team.id, $1 FROM team
     JOIN organization ON organization.id = team.organization_id
     JOIN team_grant ON team_grant.team_id = team.id
     WHERE organization.is_default AND team_grant.permission = '*'
     ON CONFLICT DO NOTHING`,
    [userIntegrationId],
  );
}
