import { Client } from 'pg';

// Direct Postgres access for the full-stack frontend tests, mirroring how
// the backend e2e tests manage their own data (Trello ioOIGM1v).

export const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';

export function createDbClient(): Client {
  return new Client({
    host: process.env.POSTGRES_URL ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USERNAME ?? 'postgres',
    password: process.env.POSTGRES_PASSWORD ?? 'postgres',
    database: process.env.POSTGRES_DB ?? 'canknowpy_test',
  });
}

// Truncate every table (cascading FKs, resetting identities) except the
// migration ledger and `permission`, which migrations fill - the frontend
// equivalent of the backend's App.clearDatabase() (test/util/app.module.ts).
// Discovers tables dynamically so new entities are covered automatically.
// Call in beforeEach so every test is atomic.
export async function clearDatabase(db: Client): Promise<void> {
  const { rows } = await db.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename NOT IN ('migrations', 'permission')`,
  );
  if (rows.length === 0) {
    return;
  }
  const tables = rows.map((r) => `"${r.tablename}"`).join(', ');
  await db.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

// Look up a user's id by email - needed by seed helpers that reference a
// user_id FK after seedUser/seedAndLogin created the row.
export async function getUserId(db: Client, email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM "user" WHERE email = $1',
    [email],
  );
  if (rows.length === 0) {
    throw new Error(`no user found for ${email}`);
  }
  return rows[0].id;
}
