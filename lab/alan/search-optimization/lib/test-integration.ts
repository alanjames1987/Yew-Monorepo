import { randomUUID } from 'crypto';
import { Client } from 'pg';
import { env } from './env';

/**
 * Looks up (or creates) the one consolidated test-user integration for a
 * domain - shared by copy-from-user.ts and generate-synthetic-content.ts
 * so both write content under the same integration per domain instead of
 * each spawning their own.
 */
export async function getOrCreateTestIntegration(pg: Client, domain: string, integrationId?: string): Promise<string> {
  const { rows: existing } = await pg.query(
    `SELECT id FROM user_integration WHERE user_id = $1 AND integration_domain = $2 LIMIT 1`,
    [env.testUserId, domain],
  );
  if (existing.length) return existing[0].id;

  const id = randomUUID();
  await pg.query(
    `INSERT INTO user_integration
       (id, user_id, integration_id, integration_domain, credentials, config, meta, status, sync_status, poll_interval_minutes)
     VALUES ($1, $2, $3, $4, '{}', $5, '{}', 'active', 'paused', 15)`,
    [id, env.testUserId, integrationId ?? domain, domain, JSON.stringify({ note: 'search-optimization: synthetic/copied test data' })],
  );
  return id;
}
