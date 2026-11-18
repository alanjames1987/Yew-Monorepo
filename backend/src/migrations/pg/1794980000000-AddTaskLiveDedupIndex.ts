import { MigrationInterface, QueryRunner } from 'typeorm';

// De-dup at the database level for the task table (Trello cbm9FjM0): at most one
// LIVE ('queued'/'active') task per content-derived dedup key (bull_job_id).
// This makes the producer the owner of de-duplication - it inserts the queued
// row first and relies on this constraint to reject a second copy - instead of
// depending on Bull's broker-specific jobId collision (which doesn't survive a
// move to RabbitMQ). Partial so terminal rows (completed/failed/stalled) are
// history and never block re-enqueuing the same task on the next poll cycle.
//
// Same partial-unique-index pattern already used for oauth_consent, user.email,
// and user_integration_embedding_config.
export class AddTaskLiveDedupIndex1794980000000 implements MigrationInterface {
  name = 'AddTaskLiveDedupIndex1794980000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Pre-existing drift/races could have left more than one live row for the
    // same bull_job_id; collapse to the most recent so the unique index can
    // build. The older copies are retired as 'stalled' (a terminal state).
    await queryRunner.query(`
      WITH ranked AS (
        SELECT id,
               row_number() OVER (
                 PARTITION BY bull_job_id
                 ORDER BY created_at DESC, id DESC
               ) AS rn
        FROM user_integration_content_task
        WHERE status IN ('queued', 'active') AND bull_job_id IS NOT NULL
      )
      UPDATE user_integration_content_task t
      SET status = 'stalled', finished_at = now(), updated_at = now()
      FROM ranked r
      WHERE t.id = r.id AND r.rn > 1
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_task_live_bull_job_id"
        ON "user_integration_content_task" ("bull_job_id")
        WHERE status IN ('queued', 'active')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."UQ_task_live_bull_job_id"`);
  }
}
