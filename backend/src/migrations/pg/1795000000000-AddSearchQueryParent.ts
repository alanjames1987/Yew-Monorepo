import { MigrationInterface, QueryRunner } from 'typeorm';

// Links a search to the search that caused it (qpjOXRxe). The in-app agent
// makes its own MCP searches while answering a user's search; each of those
// MCP rows points back at the user's search here so history can show the
// whole tree. Null for user searches and for searches from outside MCP
// clients. SET NULL (not CASCADE) so deleting a parent keeps the children's
// own history.
export class AddSearchQueryParent1795000000000 implements MigrationInterface {
  name = 'AddSearchQueryParent1795000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "search_query" ADD "parent_search_query_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "search_query" ADD CONSTRAINT "FK_search_query_parent_search_query_id" FOREIGN KEY ("parent_search_query_id") REFERENCES "search_query"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_search_query_parent_search_query_id" ON "search_query" ("parent_search_query_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_search_query_parent_search_query_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "search_query" DROP CONSTRAINT "FK_search_query_parent_search_query_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "search_query" DROP COLUMN "parent_search_query_id"`,
    );
  }
}
