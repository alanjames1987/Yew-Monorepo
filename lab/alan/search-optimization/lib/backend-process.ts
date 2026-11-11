import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import { env } from './env';
import { getUptime } from './backend-client';

const BACKEND_DIR = path.join(__dirname, '..', '..', '..', '..', 'backend');

let child: ChildProcess | null = null;

/**
 * Launches the backend ONCE as a local process pointed at the real prod
 * Postgres/OpenSearch/Redis (see .env). Migrations never auto-run from this
 * path - that only happens in the Docker image's own CMD script - so
 * routine iteration is safe by default. INTEGRATIONS_ENABLED=false so this
 * never triggers live polling against real Gmail/crawler/FTP/Calendar
 * sources.
 *
 * Deliberately `start:dev` (`nest start --watch`), not plain `nest start` -
 * tried plain `nest start` first to avoid racing watch-mode's own
 * auto-restart against an explicit per-knob stop/start, but that meant a
 * full cold TypeScript rebuild on every single knob change, which under
 * real system load turned a ~90s iteration into something that never
 * finished in a reasonable test window. The actual fix is waitForRestart()
 * below: don't fight watch-mode's restart, ride it - one restart
 * mechanism (watch-mode's own, fast/incremental), not two.
 */
export async function startBackend(): Promise<void> {
  if (child) throw new Error('backend already running - call stopBackend() first');

  child = spawn('pnpm', ['run', 'start:dev'], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HTTP_PORT: env.backendHttpPort,
      INTEGRATIONS_ENABLED: 'false',
      POSTGRES_URL: env.postgresUrl,
      POSTGRES_PORT: env.postgresPort,
      POSTGRES_USERNAME: env.postgresUsername,
      POSTGRES_PASSWORD: env.postgresPassword,
      POSTGRES_DB: env.postgresDb,
      OPENSEARCH_HOST: env.openSearchHost,
      OPENSEARCH_PORT: env.openSearchPort,
      OPENSEARCH_USERNAME: env.openSearchUsername,
      OPENSEARCH_PASSWORD: env.openSearchPassword,
      OPENSEARCH_INDEX: env.openSearchIndex,
      REDIS_HOST: env.redisHost,
      REDIS_PORT: env.redisPort,
      REDIS_PASSWORD: env.redisPassword,
      REDIS_DB: env.redisDb,
      SESSION_SECRET: env.sessionSecret,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout?.on('data', (d) => process.stdout.write(`[backend] ${d}`));
  child.stderr?.on('data', (d) => process.stderr.write(`[backend] ${d}`));

  await waitForFreshUptime(null, 120_000);
}

/**
 * Call this after editing a source file (a knob's apply()) instead of
 * stopBackend()+startBackend() - watch-mode already restarts on its own
 * when the file changes. Confirms that restart actually happened (rather
 * than just confirming the OLD process is still alive) by watching the
 * reported uptime drop to a fresh, small value - and requires 2
 * consecutive healthy reads once it's back, since a single pass can be a
 * false positive right as the server finishes booting (confirmed the hard
 * way - a query right after one successful health check got a raw socket
 * reset on the very first request of a run).
 */
export async function waitForRestart(): Promise<void> {
  // Tiny buffer before reading "before" - if watch-mode's restart somehow
  // completed within the near-zero gap between the file write and this
  // read, we'd capture the NEW process's uptime as "before" and never see
  // a drop to compare against. Unlikely given real compile+boot times,
  // but cheap to guard against.
  await new Promise((r) => setTimeout(r, 500));
  const before = await getUptime();
  await waitForFreshUptime(before, 60_000);
}

async function waitForFreshUptime(previousUptime: number | null, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let consecutiveFreshReads = 0;
  while (Date.now() < deadline) {
    const uptime = await getUptime();
    // "Fresh" = reachable, and (no previous reading to compare against, or
    // uptime dropped - proof this is a NEW process, not the same one
    // still running).
    const isFresh = uptime !== null && (previousUptime === null || uptime < previousUptime);
    if (isFresh) {
      consecutiveFreshReads++;
      if (consecutiveFreshReads >= 2) return;
    } else {
      consecutiveFreshReads = 0;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`backend did not restart within ${timeoutMs}ms`);
}

export async function stopBackend(): Promise<void> {
  if (!child) return;
  const exiting = child;
  // Wait for the actual exit, not just the signal being sent.
  const exited = new Promise<void>((resolve) => exiting.once('exit', () => resolve()));
  exiting.kill('SIGTERM');
  child = null;
  await exited;
}
