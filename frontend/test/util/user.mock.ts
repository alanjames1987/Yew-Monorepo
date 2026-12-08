import { Client } from 'pg';
import * as argon2 from 'argon2';
import type { Page } from '@playwright/test';

import { BACKEND_URL } from './database';

// User/session test helpers, mirroring the backend's test/util/user.mock.ts
// (userMock / createUser / createUserAndSessionCookie).

// Fixed, non-secret test credentials. Email is pre-normalized (lowercase,
// no whitespace) to match UserEntity's email transformer, since a direct
// INSERT bypasses it. Password >= 8 chars (UserEntity @MinLength).
export const userMock = {
  email: 'playwright@example.com',
  password: 'Passw0rd!23',
};

// Insert a user exactly like the backend's UserEntity hashPassword hook
// (argon2.hash of the plaintext). id / name / timestamps take column
// defaults. Like UserService.createOne, the account joins the default
// organization and its Main team, creating them (as their owner) if this is
// the first one, and gets `*` there.
export async function seedUser(
  db: Client,
  email: string = userMock.email,
  password: string = userMock.password,
): Promise<void> {
  const hashedPassword = await argon2.hash(password);
  // One transaction: a new organization's owner must be a member, which
  // the database checks at commit
  await db.query('BEGIN');
  const { rows } = await db.query<{ id: string }>(
    'INSERT INTO "user" (email, password) VALUES ($1, $2) RETURNING id',
    [email, hashedPassword],
  );
  const userId = rows[0].id;
  await db.query(
    `INSERT INTO "organization" (name, is_default, owner_user_id)
     SELECT 'Default', true, $1
     WHERE NOT EXISTS (SELECT 1 FROM "organization" WHERE is_default)`,
    [userId],
  );
  await db.query(
    `INSERT INTO "team" (organization_id, name, is_default)
     SELECT o.id, 'Main', true FROM "organization" o
     WHERE o.is_default AND NOT EXISTS (
       SELECT 1 FROM "team" t WHERE t.organization_id = o.id AND t.is_default
     )`,
  );
  await db.query(
    `INSERT INTO "organization_user" (organization_id, user_id)
     SELECT id, $1 FROM "organization" WHERE is_default`,
    [userId],
  );
  await db.query(
    `INSERT INTO "team_user" (organization_id, team_id, user_id)
     SELECT t.organization_id, t.id, $1 FROM "team" t
     JOIN "organization" o ON o.id = t.organization_id
     WHERE o.is_default AND t.is_default`,
    [userId],
  );
  // Every test user may do everything: they're on the default
  // organization's Admins team, which holds `*` (Trello 8rgMr2wW)
  await db.query(
    `INSERT INTO "team" (organization_id, name, is_default)
     SELECT o.id, 'Admins', false FROM "organization" o
     WHERE o.is_default AND NOT EXISTS (
       SELECT 1 FROM "team" t WHERE t.organization_id = o.id AND t.name = 'Admins'
     )`,
  );
  await db.query(
    `INSERT INTO "team_grant" (team_id, permission)
     SELECT t.id, '*' FROM "team" t
     JOIN "organization" o ON o.id = t.organization_id
     WHERE o.is_default AND t.name = 'Admins'
     ON CONFLICT DO NOTHING`,
  );
  await db.query(
    `INSERT INTO "team_user" (organization_id, team_id, user_id)
     SELECT t.organization_id, t.id, $1 FROM "team" t
     JOIN "organization" o ON o.id = t.organization_id
     WHERE o.is_default AND t.name = 'Admins'`,
    [userId],
  );
  await db.query('COMMIT');
}

// Log in over the API. page.request shares the browser context's cookie
// jar, so the session cookie it sets is sent on subsequent page.goto()s -
// i.e. the page is authenticated without driving the login form.
export async function login(
  page: Page,
  email: string = userMock.email,
  password: string = userMock.password,
): Promise<void> {
  const res = await page.request.post(`${BACKEND_URL}/v1/user-session`, {
    data: { email, password },
  });
  if (!res.ok()) {
    throw new Error(`login failed: ${res.status()} ${await res.text()}`);
  }
}

// Seed a user and authenticate the page in one step.
export async function seedAndLogin(db: Client, page: Page): Promise<void> {
  await seedUser(db);
  await login(page);
}
