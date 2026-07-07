import { MigrationInterface, QueryRunner } from 'typeorm';

// Removes the uniqueness constraint on (user_id, integration_id) - a user
// should be able to have multiple integrations of the same domain (e.g.
// several crawlers pointed at different sites). No migration in this repo
// created this index by name (it predates the migration-only convention),
// so this looks it up dynamically by its column set rather than assuming a
// specific auto-generated name.
export class DropUserIntegrationDomainUniqueness1770200000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        idx_name text;
      BEGIN
        SELECT ix.relname INTO idx_name
        FROM pg_index i
        JOIN pg_class ix ON ix.oid = i.indexrelid
        JOIN pg_class t ON t.oid = i.indrelid
        WHERE t.relname = 'user_integration'
          AND i.indisunique = true
          AND (
            SELECT array_agg(a.attname ORDER BY a.attname)
            FROM unnest(i.indkey) AS attnum
            JOIN pg_attribute a
              ON a.attrelid = t.oid AND a.attnum = attnum
          ) = ARRAY['integration_id', 'user_id']::name[];

        IF idx_name IS NOT NULL THEN
          EXECUTE format('DROP INDEX IF EXISTS %I', idx_name);
        END IF;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_integration_user_id_integration_id"
      ON "user_integration" ("user_id", "integration_id");
    `);
  }
}
