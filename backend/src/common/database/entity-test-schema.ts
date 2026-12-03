import { Client } from 'pg';

// Entity specs build their tables with synchronize + dropSchema. They do it
// in this schema instead of public, which holds the tables migrations built
// for the e2e tests, so a unit run never deletes those.
export const ENTITY_TEST_SCHEMA = 'unit_entity';

export async function createEntityTestSchema(): Promise<string> {
  const client = new Client({
    host: process.env.POSTGRES_URL,
    port: parseInt(process.env.POSTGRES_PORT),
    user: process.env.POSTGRES_USERNAME,
    password: process.env.POSTGRES_PASSWORD,
    database: process.env.POSTGRES_DB,
  });
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${ENTITY_TEST_SCHEMA}"`);
  } finally {
    await client.end();
  }
  return ENTITY_TEST_SCHEMA;
}
