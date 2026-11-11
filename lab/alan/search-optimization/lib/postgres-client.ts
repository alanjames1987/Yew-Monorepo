import { Client } from 'pg';
import { env } from './env';

export function newPostgresClient(): Client {
  return new Client({
    host: env.postgresUrl,
    port: Number(env.postgresPort),
    user: env.postgresUsername,
    password: env.postgresPassword,
    database: env.postgresDb,
  });
}
