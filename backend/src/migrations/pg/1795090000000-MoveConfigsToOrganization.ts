import { MigrationInterface, QueryRunner } from 'typeorm';

// Configs move from the user to the organization (Trello yZHpHevi).
//
// Embedding, rag (summary), agent, rerank and citation configs, and the rag
// and agent config history tables, are owned by an organization. user_id
// becomes created_by_user_id: who made the config (or the history row's
// change), kept for auditing, with no access attached.
//
// Integrations and their content also get organization_id, so the members
// of an organization can search each other's content. user_id stays on
// both: it still says whose integration and content it is.
//
// Every existing row goes to the default organization, which every account
// is already in (1795080000000). If rows exist but no default organization
// does (every account was deleted), one is created here so the backfill has
// somewhere to put them.
//
// The new foreign keys are ON DELETE NO ACTION: organizations can't be
// deleted for now, and deleting one must clean up its configs in code
// (OpenSearch indexes, outputs, defaults), never by database cascade.
const CONFIG_TABLES: Array<{
  table: string;
  oldUserIndex: string;
  createdByIndex: string;
  organizationIndex: string;
}> = [
  {
    table: 'embedding_config',
    oldUserIndex: 'IDX_9776dae0d3b711bf63ed247fce',
    createdByIndex: 'IDX_2660de45cf72a42864c513e511',
    organizationIndex: 'IDX_120934bc87d3ec7b0bb303add3',
  },
  {
    table: 'rag_config',
    oldUserIndex: 'IDX_2c78ca63d47a36113d7717a300',
    createdByIndex: 'IDX_f1fe05535f343f76f0280a8553',
    organizationIndex: 'IDX_86f5164333cd25112d614d86a0',
  },
  {
    table: 'agent_config',
    oldUserIndex: 'IDX_0feda6bff9ed0a31edf8475394',
    createdByIndex: 'IDX_353dec54b29c1418ebb691b07d',
    organizationIndex: 'IDX_fe1fde928168dc8c9c7dd01082',
  },
  {
    table: 'rerank_config',
    oldUserIndex: 'IDX_rerank_config_user_id',
    createdByIndex: 'IDX_b47a664b6600e08fb338a2a65d',
    organizationIndex: 'IDX_67b334c1ac36212971b0d30051',
  },
  {
    table: 'citation_config',
    oldUserIndex: 'IDX_citation_config_user_id',
    createdByIndex: 'IDX_cdfe46e9f56e9dae20a740bf8c',
    organizationIndex: 'IDX_cb54de9a72ac9e441ee7eeca8f',
  },
];

// History rows take their organization from the parent config.
const HISTORY_TABLES: Array<{
  table: string;
  parentTable: string;
  parentColumn: string;
  oldUserIndex: string;
  createdByIndex: string;
  organizationIndex: string;
}> = [
  {
    table: 'rag_config_history',
    parentTable: 'rag_config',
    parentColumn: 'rag_config_id',
    oldUserIndex: 'IDX_rag_config_history_user_id',
    createdByIndex: 'IDX_87c9a8047c7ed2f8abb6988c41',
    organizationIndex: 'IDX_f92a7499ae3279bc69c1600c10',
  },
  {
    table: 'agent_config_history',
    parentTable: 'agent_config',
    parentColumn: 'agent_config_id',
    oldUserIndex: 'IDX_agent_config_history_user_id',
    createdByIndex: 'IDX_fc840099042cdcb467d46b1c0b',
    organizationIndex: 'IDX_728c1d384fd07388984cca74be',
  },
];

const DEFAULT_ORGANIZATION = `(SELECT "id" FROM "organization" WHERE "is_default")`;

export class MoveConfigsToOrganization1795090000000 implements MigrationInterface {
  name = 'MoveConfigsToOrganization1795090000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const ownedTables = [
      ...CONFIG_TABLES.map((t) => t.table),
      'user_integration',
    ];
    const anyRows = ownedTables
      .map((table) => `EXISTS (SELECT 1 FROM "${table}")`)
      .join(' OR ');

    await queryRunner.query(
      `INSERT INTO "organization" ("name", "is_default") SELECT 'Default', true WHERE NOT EXISTS (SELECT 1 FROM "organization" WHERE "is_default") AND (${anyRows})`,
    );
    await queryRunner.query(
      `INSERT INTO "team" ("organization_id", "name", "is_default") SELECT "organization"."id", 'Main', true FROM "organization" WHERE "organization"."is_default" AND NOT EXISTS (SELECT 1 FROM "team" WHERE "team"."organization_id" = "organization"."id" AND "team"."is_default")`,
    );

    for (const t of CONFIG_TABLES) {
      await this.moveOwner(queryRunner, t, DEFAULT_ORGANIZATION);
    }

    for (const t of HISTORY_TABLES) {
      await this.moveOwner(
        queryRunner,
        t,
        `(SELECT "organization_id" FROM "${t.parentTable}" WHERE "${t.parentTable}"."id" = "${t.table}"."${t.parentColumn}")`,
      );
    }

    await this.addOrganization(
      queryRunner,
      'user_integration',
      'IDX_e0876a0025501524c246545227',
      DEFAULT_ORGANIZATION,
    );
    await this.addOrganization(
      queryRunner,
      'user_integration_content',
      'IDX_67c54758c0c35450d8580d4c30',
      `(SELECT "organization_id" FROM "user_integration" WHERE "user_integration"."id" = "user_integration_content"."user_integration_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Lossy once configs are shared: each config goes back to whoever
    // created it.
    for (const [table, index] of [
      ['user_integration_content', 'IDX_67c54758c0c35450d8580d4c30'],
      ['user_integration', 'IDX_e0876a0025501524c246545227'],
    ]) {
      await queryRunner.query(`DROP INDEX "public"."${index}"`);
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP CONSTRAINT "FK_${table}_organization_id"`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "organization_id"`,
      );
    }

    for (const t of [...HISTORY_TABLES, ...CONFIG_TABLES]) {
      await queryRunner.query(`DROP INDEX "public"."${t.organizationIndex}"`);
      await queryRunner.query(`DROP INDEX "public"."${t.createdByIndex}"`);
      await queryRunner.query(
        `ALTER TABLE "${t.table}" DROP CONSTRAINT "FK_${t.table}_organization_id"`,
      );
      await queryRunner.query(
        `ALTER TABLE "${t.table}" DROP CONSTRAINT "FK_${t.table}_created_by_user_id"`,
      );
      await queryRunner.query(
        `ALTER TABLE "${t.table}" DROP COLUMN "organization_id"`,
      );
      await queryRunner.query(
        `ALTER TABLE "${t.table}" RENAME COLUMN "created_by_user_id" TO "user_id"`,
      );
      await queryRunner.query(
        `ALTER TABLE "${t.table}" ADD CONSTRAINT "FK_${t.table}_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
      );
      await queryRunner.query(
        `CREATE INDEX "${t.oldUserIndex}" ON "${t.table}" ("user_id")`,
      );
    }
  }

  // user_id -> created_by_user_id, plus a backfilled organization_id
  private async moveOwner(
    queryRunner: QueryRunner,
    t: {
      table: string;
      oldUserIndex: string;
      createdByIndex: string;
      organizationIndex: string;
    },
    organizationExpression: string,
  ): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."${t.oldUserIndex}"`);
    await queryRunner.query(
      `ALTER TABLE "${t.table}" DROP CONSTRAINT "FK_${t.table}_user_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "${t.table}" RENAME COLUMN "user_id" TO "created_by_user_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "${t.table}" ADD CONSTRAINT "FK_${t.table}_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "${t.createdByIndex}" ON "${t.table}" ("created_by_user_id")`,
    );
    await this.addOrganization(
      queryRunner,
      t.table,
      t.organizationIndex,
      organizationExpression,
    );
  }

  private async addOrganization(
    queryRunner: QueryRunner,
    table: string,
    index: string,
    organizationExpression: string,
  ): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "${table}" ADD "organization_id" uuid`,
    );
    await queryRunner.query(
      `UPDATE "${table}" SET "organization_id" = ${organizationExpression}`,
    );
    await queryRunner.query(
      `ALTER TABLE "${table}" ALTER COLUMN "organization_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_organization_id" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "${index}" ON "${table}" ("organization_id")`,
    );
  }
}
