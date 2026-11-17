// One-off backfill: mirror the tasks currently sitting in the Bull `task-runner`
// queue into the Postgres `task` table, so the live view shows the existing
// backlog instead of only tasks captured after the TaskMirrorService listeners
// came online.
//
// Idempotent: a job is inserted only if no NON-terminal (queued/active) row
// already exists for its bullJobId - exactly the correlation key the live mirror
// uses - so this coexists with the running mirror and can be re-run any time; it
// only fills gaps. Credentials/config/syncState are stripped before persisting,
// matching the live path.
//
// Needs direct Redis + Postgres access. The simplest way to run it against prod
// is inside the backend container, which already has bull/pg and the right env:
//   see README.md.
//
// Flags:
//   --dry-run   scan and report counts, write nothing
//   --page=N    queue page size (default 500)

const Queue = require('bull');
const { Client } = require('pg');

const REDACTED_KEYS = ['credentials', 'config', 'syncState'];
// Bull job states that mean "still in the queue". active -> active; everything
// else pending -> queued (our table only models those two live states).
const QUEUE_STATES = ['waiting', 'active', 'delayed', 'paused'];

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

function statusForState(state) {
  return state === 'active' ? 'active' : 'queued';
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const pageArg = process.argv.find((a) => a.startsWith('--page='));
  const page = pageArg ? parseInt(pageArg.split('=')[1], 10) : 500;

  const queue = new Queue('task-runner', {
    redis: {
      host: env('REDIS_HOST', 'localhost'),
      port: parseInt(env('REDIS_PORT', '6379'), 10),
      password: env('REDIS_PASSWORD', undefined),
      db: parseInt(env('REDIS_DB', '0'), 10),
    },
  });

  const pg = new Client({
    host: env('POSTGRES_URL', 'localhost'),
    port: parseInt(env('POSTGRES_PORT', '5432'), 10),
    user: env('POSTGRES_USERNAME', 'postgres'),
    password: env('POSTGRES_PASSWORD', undefined),
    database: env('POSTGRES_DB', 'yew'),
    ssl: false,
  });
  await pg.connect();

  const counts = await queue.getJobCounts();
  console.log('Queue job counts:', counts);
  console.log(dryRun ? '(dry run - no writes)\n' : '');

  let scanned = 0;
  let inserted = 0;
  let skippedExisting = 0;
  let skippedNoUser = 0;

  for (const state of QUEUE_STATES) {
    let start = 0;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const jobs = await queue.getJobs([state], start, start + page - 1);
      if (!jobs.length) break;

      for (const job of jobs) {
        if (!job) continue;
        scanned++;

        const data = job.data || {};
        if (!data.userId) {
          skippedNoUser++;
          continue;
        }

        const bullJobId = String(job.id);
        const status = statusForState(state);
        const payload = { ...data };
        for (const key of REDACTED_KEYS) delete payload[key];

        if (dryRun) {
          inserted++;
          continue;
        }

        // Single-statement idempotent insert: only write when no live row for
        // this bullJobId already exists.
        const now = new Date();
        const result = await pg.query(
          `INSERT INTO user_integration_content_task
             (user_id, user_integration_id, integration_domain, task_type,
              bull_job_id, status, payload, attempts_made, queued_at, started_at)
           SELECT $1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10
           WHERE NOT EXISTS (
             SELECT 1 FROM user_integration_content_task
             WHERE bull_job_id = $5::varchar AND status IN ('queued', 'active')
           )`,
          [
            data.userId,
            data.userIntegrationId ?? null,
            data.integrationDomain ?? 'unknown',
            data.task?.type ?? 'unknown',
            bullJobId,
            status,
            JSON.stringify(payload),
            job.attemptsMade ?? null,
            status === 'queued' ? now : null,
            status === 'active' ? now : null,
          ],
        );

        if (result.rowCount > 0) inserted++;
        else skippedExisting++;
      }

      if (jobs.length < page) break;
      start += page;
    }
  }

  console.log('\nBackfill summary:');
  console.log(`  scanned:          ${scanned}`);
  console.log(`  inserted:         ${inserted}`);
  console.log(`  skipped (exists): ${skippedExisting}`);
  console.log(`  skipped (no userId): ${skippedNoUser}`);

  await pg.end();
  await queue.close();
}

main().catch((error) => {
  console.error('Backfill failed:', error);
  process.exit(1);
});
