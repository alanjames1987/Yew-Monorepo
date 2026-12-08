import { DataSource } from 'typeorm';

// Test users get `*` in the default organization (see app.module.ts), which
// makes them its admins: `*` includes `.others`, so they reach other
// members' rows. This turns one into a plain member instead: every
// permission except the `.others` ones and managing grants, so they can do
// everything for themselves and nothing for anyone else (Trello RF4uCiqn).
export async function asMember(
  dataSource: DataSource,
  userId: string,
): Promise<void> {
  await dataSource.transaction(async (manager) => {
    await manager.query('DELETE FROM "grant" WHERE user_id = $1', [userId]);
    await manager.query(
      `INSERT INTO "grant" (organization_id, user_id, permission)
       SELECT organization.id, $1, permission.name
       FROM organization, permission
       WHERE organization.is_default
         AND permission.name <> '*'
         AND permission.name NOT LIKE '%.others'
         AND permission.name NOT LIKE 'grant.%'`,
      [userId],
    );
  });
}
