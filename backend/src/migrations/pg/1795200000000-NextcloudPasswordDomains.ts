import { MigrationInterface, QueryRunner } from 'typeorm';

// The Nextcloud Calendar and Notes integrations were renamed to say they
// sign in with a password, like Nextcloud Talk - Password (a7a3937a). Their
// saved integrations, configs, content and tasks follow, so they keep
// syncing. Content ids keep their old prefix, so nothing is indexed twice.
// The OpenSearch migration of the same name renames the search documents.
const RENAMES: [string, string][] = [
  ['nextcloud-calendar', 'nextcloud-calendar-password'],
  ['nextcloud-notes', 'nextcloud-notes-password'],
];

const TABLES = [
  'user_integration',
  'user_integration_content',
  'user_integration_content_task',
];

export class NextcloudPasswordDomains1795200000000 implements MigrationInterface {
  name = 'NextcloudPasswordDomains1795200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [from, to] of RENAMES) {
      await this.rename(queryRunner, from, to);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [from, to] of RENAMES) {
      await this.rename(queryRunner, to, from);
    }
  }

  private async rename(
    queryRunner: QueryRunner,
    from: string,
    to: string,
  ): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(
        `UPDATE "${table}" SET integration_domain = $2 WHERE integration_domain = $1`,
        [from, to],
      );
    }
    // One config per user and integration: one already saved under the new
    // name wins
    await queryRunner.query(
      `UPDATE integration_config old SET integration_domain = $2
       WHERE old.integration_domain = $1
         AND NOT EXISTS (
           SELECT 1 FROM integration_config taken
           WHERE taken.user_id IS NOT DISTINCT FROM old.user_id
             AND taken.integration_domain = $2
         )`,
      [from, to],
    );
  }
}
