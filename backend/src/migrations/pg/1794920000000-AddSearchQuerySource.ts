import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds a first-class `source` column to search_query recording where each
// search came from ('api' = REST GET /v1/search, 'mcp' = the MCP search
// tool). See Trello qlzkg7F8. Previously the MCP tool buried source:'mcp'
// inside the `query` jsonb and the REST controller stamped nothing, so
// origin wasn't queryable. Existing rows are accurately classifiable: MCP
// rows already carry query->>'source' = 'mcp', and every other row came from
// the REST controller (the only other caller), so the backfill is exact and
// the column can be NOT NULL with no unknowns.
export class AddSearchQuerySource1794920000000 implements MigrationInterface {
  name = 'AddSearchQuerySource1794920000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add nullable first so the backfill can populate existing rows before
    // the NOT NULL constraint is enforced.
    await queryRunner.query(
      `ALTER TABLE "search_query" ADD "source" character varying(20)`,
    );
    await queryRunner.query(
      `UPDATE "search_query" SET "source" = CASE WHEN "query"->>'source' = 'mcp' THEN 'mcp' ELSE 'api' END`,
    );
    await queryRunner.query(
      `ALTER TABLE "search_query" ALTER COLUMN "source" SET NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "search_query" DROP COLUMN "source"`);
  }
}
