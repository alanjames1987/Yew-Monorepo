import { MigrationInterface, QueryRunner } from 'typeorm';

// Every request runs in one organization, and everything belongs to exactly
// one (Trello ejNdM3Ei). Reverses ReachIntegrationsThroughMembership
// (1795100000000, Trello Is7LcIGz) on purpose: reaching integrations through
// membership let anyone in two organizations be seen by both.
//
// Gives these tables an organization_id, filled in from the data (no
// organization id is written into this migration; it runs on installs we
// don't know about):
//
// - user_integration: the organization its team shares are in, when they're
//   all in one; otherwise its owner's home organization. Shares in any other
//   organization are dropped. Content, tasks and attached embedding configs
//   stay without a column: they're in their integration's organization.
// - search_query, api_key, oauth_consent (and through it every OAuth code
//   and token), integration_config, user_setting, tutorial_status: the
//   owner's home organization
// - rag_output, agent_output: their search's organization
//
// Someone's home organization is the one they joined first.
//
// A user who owns any of these rows but is in no organization stops the
// migration rather than having their data guessed at.
//
// The foreign keys are ON DELETE NO ACTION like the configs'
// (MoveConfigsToOrganization1795090000000): organizations can't be deleted
// yet, and deleting one must clean up in code.

// Tables whose rows go to their owner's home organization
const HOME_TABLES = [
  'search_query',
  'api_key',
  'oauth_consent',
  'integration_config',
  'user_setting',
  'tutorial_status',
] as const;

// Defaults a user's settings point at, and the config table each is in
const SETTING_CONFIGS = [
  ['default_search_embedding_config_id', 'embedding_config'],
  ['default_rag_config_id', 'rag_config'],
  ['default_agent_config_id', 'agent_config'],
  ['default_rerank_config_id', 'rerank_config'],
  ['default_citation_config_id', 'citation_config'],
] as const;

export class OneOrganizationPerRequest1795230000000 implements MigrationInterface {
  name = 'OneOrganizationPerRequest1795230000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TEMPORARY TABLE "home_organization" ON COMMIT DROP AS
       SELECT DISTINCT ON (organization_user.user_id)
              organization_user.user_id, organization_user.organization_id
       FROM organization_user
       JOIN organization ON organization.id = organization_user.organization_id
       ORDER BY organization_user.user_id,
                organization_user.created_at,
                organization.is_default DESC,
                organization.created_at,
                organization.id`,
    );

    const owners = [
      'user_integration',
      ...HOME_TABLES,
      'rag_output',
      'agent_output',
    ]
      .map((table) => `SELECT user_id FROM "${table}"`)
      .join(' UNION ');
    const homeless: { user_id: string }[] = await queryRunner.query(
      `SELECT DISTINCT owner.user_id FROM (${owners}) owner
       WHERE NOT EXISTS (SELECT 1 FROM home_organization WHERE home_organization.user_id = owner.user_id)`,
    );
    if (homeless.length) {
      throw new Error(
        `OneOrganizationPerRequest: ${homeless.length} user(s) own data but belong to no organization (${homeless
          .map((row) => row.user_id)
          .join(', ')}). Add each to an organization, then run it again.`,
      );
    }

    // Integrations: the organization their shares are in, if only one
    await this.addColumn(queryRunner, 'user_integration');
    await queryRunner.query(
      `UPDATE "user_integration" SET "organization_id" = COALESCE(
         (SELECT MIN(team.organization_id::text)::uuid
          FROM team_user_integration
          JOIN team ON team.id = team_user_integration.team_id
          WHERE team_user_integration.user_integration_id = user_integration.id
          HAVING COUNT(DISTINCT team.organization_id) = 1),
         (SELECT organization_id FROM home_organization
          WHERE home_organization.user_id = user_integration.user_id))`,
    );
    await queryRunner.query(
      `DELETE FROM "team_user_integration"
       USING team, user_integration
       WHERE team.id = team_user_integration.team_id
         AND user_integration.id = team_user_integration.user_integration_id
         AND team.organization_id <> user_integration.organization_id`,
    );
    await this.finishColumn(queryRunner, 'user_integration');

    for (const table of HOME_TABLES) {
      await this.addColumn(queryRunner, table);
      await queryRunner.query(
        `UPDATE "${table}" SET "organization_id" = home_organization.organization_id
         FROM home_organization
         WHERE home_organization.user_id = "${table}".user_id`,
      );
      await this.finishColumn(queryRunner, table);
    }

    for (const table of ['rag_output', 'agent_output']) {
      await this.addColumn(queryRunner, table);
      await queryRunner.query(
        `UPDATE "${table}" SET "organization_id" = COALESCE(
           (SELECT search_query.organization_id FROM search_query
            WHERE search_query.id = "${table}".search_query_id),
           (SELECT organization_id FROM home_organization
            WHERE home_organization.user_id = "${table}".user_id))`,
      );
      await this.finishColumn(queryRunner, table);
    }

    // A setting may only point at a config in its own organization
    for (const [column, configTable] of SETTING_CONFIGS) {
      await queryRunner.query(
        `UPDATE "user_setting" SET "${column}" = NULL
         FROM "${configTable}"
         WHERE "${configTable}".id = user_setting."${column}"
           AND "${configTable}".organization_id <> user_setting.organization_id`,
      );
    }

    // Uniqueness is now per organization
    await queryRunner.query(`DROP INDEX "UQ_user_setting_user_id"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_user_setting_user_id_organization_id" ON "user_setting" ("user_id", "organization_id")`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_tutorial_status_user_id_tutorial_name"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_tutorial_status_user_id_organization_id_tutorial_name" ON "tutorial_status" ("user_id", "organization_id", "tutorial_name")`,
    );
    await queryRunner.query(
      `DROP INDEX "UQ_integration_config_user_id_integration_domain"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_integration_config_user_id_organization_id_integration_domain" ON "integration_config" ("user_id", "organization_id", "integration_domain")`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_oauth_consent_user_id_oauth_client_id"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_oauth_consent_user_id_oauth_client_id_organization_id" ON "oauth_consent" ("user_id", "oauth_client_id", "organization_id") WHERE "deleted_at" IS NULL`,
    );

    // What lists filter on together
    await queryRunner.query(
      `CREATE INDEX "IDX_user_integration_organization_id_user_id" ON "user_integration" ("organization_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_search_query_organization_id_created_at" ON "search_query" ("organization_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_search_query_organization_id_user_id" ON "search_query" ("organization_id", "user_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_search_query_organization_id_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_search_query_organization_id_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_user_integration_organization_id_user_id"`,
    );

    // Lossy: where someone has a row in two organizations, only the oldest
    // is kept, so the old one-per-user indexes can come back
    for (const [table, columns] of [
      ['user_setting', 'user_id'],
      ['tutorial_status', 'user_id, tutorial_name'],
      ['integration_config', 'user_id, integration_domain'],
    ] as const) {
      await queryRunner.query(
        `DELETE FROM "${table}" newer USING "${table}" older
         WHERE ${columns
           .split(', ')
           .map((column) => `newer.${column} = older.${column}`)
           .join(' AND ')}
           AND (newer.created_at, newer.id) > (older.created_at, older.id)`,
      );
    }
    await queryRunner.query(
      `UPDATE "oauth_consent" newer SET deleted_at = now()
       FROM "oauth_consent" older
       WHERE newer.user_id = older.user_id
         AND newer.oauth_client_id = older.oauth_client_id
         AND newer.deleted_at IS NULL AND older.deleted_at IS NULL
         AND (newer.created_at, newer.id) > (older.created_at, older.id)`,
    );

    await queryRunner.query(
      `DROP INDEX "UQ_oauth_consent_user_id_oauth_client_id_organization_id"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_oauth_consent_user_id_oauth_client_id" ON "oauth_consent" ("user_id", "oauth_client_id") WHERE "deleted_at" IS NULL`,
    );
    await queryRunner.query(
      `DROP INDEX "UQ_integration_config_user_id_organization_id_integration_domain"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_integration_config_user_id_integration_domain" ON "integration_config" ("user_id", "integration_domain")`,
    );
    await queryRunner.query(
      `DROP INDEX "UQ_tutorial_status_user_id_organization_id_tutorial_name"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_tutorial_status_user_id_tutorial_name" ON "tutorial_status" ("user_id", "tutorial_name")`,
    );
    await queryRunner.query(
      `DROP INDEX "UQ_user_setting_user_id_organization_id"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_user_setting_user_id" ON "user_setting" ("user_id")`,
    );

    for (const table of [
      'agent_output',
      'rag_output',
      ...HOME_TABLES,
      'user_integration',
    ]) {
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP CONSTRAINT "FK_${table}_organization_id"`,
      );
      await queryRunner.query(`DROP INDEX "IDX_${table}_organization_id"`);
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "organization_id"`,
      );
    }
  }

  private async addColumn(queryRunner: QueryRunner, table: string) {
    await queryRunner.query(
      `ALTER TABLE "${table}" ADD "organization_id" uuid`,
    );
  }

  // Required from now on, pointing at a real organization, and indexed
  private async finishColumn(queryRunner: QueryRunner, table: string) {
    await queryRunner.query(
      `ALTER TABLE "${table}" ALTER COLUMN "organization_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_organization_id" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_${table}_organization_id" ON "${table}" ("organization_id")`,
    );
  }
}
