import { MigrationInterface, QueryRunner } from 'typeorm';

// A search's agent answer is generated once and replayed after that
// (qpjOXRxe): GET /v1/search/agent returns the stored answer instead of
// running the agent again. The agent's final 'completion' event carries the
// outcome, steps used, cited sources and any error detail; agent_output only
// stored the answer text, so the whole event is kept here for the replay.
// Nullable: rows written before this have none, and a claim row has nothing
// until complete().
export class AddAgentOutputCompletion1795020000000
  implements MigrationInterface
{
  name = 'AddAgentOutputCompletion1795020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "agent_output" ADD "completion" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "agent_output" DROP COLUMN "completion"`,
    );
  }
}
