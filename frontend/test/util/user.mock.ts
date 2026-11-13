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
// defaults.
export async function seedUser(
  db: Client,
  email: string = userMock.email,
  password: string = userMock.password,
): Promise<void> {
  const hashedPassword = await argon2.hash(password);
  await db.query('INSERT INTO "user" (email, password) VALUES ($1, $2)', [
    email,
    hashedPassword,
  ]);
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
