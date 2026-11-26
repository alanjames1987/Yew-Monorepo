import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds the foreign keys that were missing on reference columns. Each of
// these columns always held a valid id, written by application code, but
// the database never enforced it. Checked against prod on 2026-11-26
// before writing this: zero orphaned rows and zero owner mismatches, so
// every constraint validates on the existing data.
//
// ON DELETE NO ACTION matches the existing user_id FKs (search_query,
// user_session, user_integration, ...). Users and user integrations are
// soft-deleted (deleted_at), never hard-deleted by application code, so
// no delete path runs into these constraints.
const FOREIGN_KEYS: Array<[table: string, column: string, references: string]> =
  [
    ['agent_config', 'user_id', 'user'],
    ['agent_config_history', 'user_id', 'user'],
    ['agent_output', 'user_id', 'user'],
    ['api_key', 'user_id', 'user'],
    ['citation_config', 'user_id', 'user'],
    ['embedding_config', 'user_id', 'user'],
    ['integration_config', 'user_id', 'user'],
    ['rag_config', 'user_id', 'user'],
    ['rag_config_history', 'user_id', 'user'],
    ['rag_output', 'user_id', 'user'],
    ['rerank_config', 'user_id', 'user'],
    ['user_integration_content_task', 'user_id', 'user'],
    ['user_integration_embedding_config', 'user_id', 'user'],
    ['user_setting', 'user_id', 'user'],
    ['user_integration_content', 'user_integration_id', 'user_integration'],
    [
      'user_integration_content_task',
      'user_integration_id',
      'user_integration',
    ],
  ];

export class AddMissingOwnerForeignKeys1795040000000
  implements MigrationInterface
{
  name = 'AddMissingOwnerForeignKeys1795040000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column, references] of FOREIGN_KEYS) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_${column}" FOREIGN KEY ("${column}") REFERENCES "${references}"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column] of [...FOREIGN_KEYS].reverse()) {
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP CONSTRAINT "FK_${table}_${column}"`,
      );
    }
  }
}
