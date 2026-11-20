import { MigrationInterface, QueryRunner } from 'typeorm';

// A search's summary is generated once and replayed after that (qpjOXRxe):
// GET /v1/search/rag returns the stored summary instead of regenerating it.
// The stream's final 'done' event carries a human-readable status ("processed
// from 12 results") and the cited sources, and rag_output only stored the
// text, so a replay would lose its citations. Both nullable: rows written
// before this have neither, and a claim row has nothing until complete().
export class AddRagOutputStatusAndSources1795010000000
  implements MigrationInterface
{
  name = 'AddRagOutputStatusAndSources1795010000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "rag_output" ADD "status" character varying(100)`,
    );
    await queryRunner.query(`ALTER TABLE "rag_output" ADD "sources" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "rag_output" DROP COLUMN "sources"`);
    await queryRunner.query(`ALTER TABLE "rag_output" DROP COLUMN "status"`);
  }
}
