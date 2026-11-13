import { test, expect, type APIRequestContext } from '@playwright/test';
import { Client } from 'pg';
import * as argon2 from 'argon2';

import {
  FAKE_LLM_API_KEY,
  FAKE_LLM_MODEL,
  FAKE_LLM_EMBEDDING_DIMENSION,
} from './support/fake-llm-server';

// Trello ioOIGM1v - the config create API tests. Each config endpoint
// validates against the real provider on create (agent/rag invoke the chat
// model, embedding calls embedQuery + provisions an index), so we point
// each config's baseUrl at the fake OpenAI server (started in globalSetup)
// with the fake key/model - no real provider or key needed. These exercise
// the create API the frontend depends on and assert the returned object's
// flat shape, including that the secret apiKey is never returned.

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';
const FAKE_LLM_BASE_URL =
  process.env.FAKE_LLM_BASE_URL ?? 'http://localhost:8091/v1';

const USER_EMAIL = 'playwright-config@example.com';
const USER_PASSWORD = 'Passw0rd!23';

function createDbClient(): Client {
  return new Client({
    host: process.env.POSTGRES_URL ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USERNAME ?? 'postgres',
    password: process.env.POSTGRES_PASSWORD ?? 'postgres',
    database: process.env.POSTGRES_DB ?? 'yew_test',
  });
}

let db: Client;

test.beforeAll(async () => {
  db = createDbClient();
  await db.connect();
});

test.afterAll(async () => {
  await db.end();
});

test.beforeEach(async () => {
  await db.query('TRUNCATE TABLE "user" RESTART IDENTITY CASCADE');
});

// Seed a user (backend-identical argon2 hash) and log in so the request
// context carries the session cookie for the guarded config endpoints.
async function seedUserAndLogin(request: APIRequestContext): Promise<void> {
  const hashedPassword = await argon2.hash(USER_PASSWORD);
  await db.query('INSERT INTO "user" (email, password) VALUES ($1, $2)', [
    USER_EMAIL,
    hashedPassword,
  ]);
  const res = await request.post(`${BACKEND_URL}/v1/user-session`, {
    data: { email: USER_EMAIL, password: USER_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
}

// POST a create and return its `result`, surfacing the backend's response
// body in the error message if it isn't a 201.
async function createConfig(
  request: APIRequestContext,
  path: string,
  data: Record<string, unknown>,
): Promise<any> {
  const res = await request.post(`${BACKEND_URL}${path}`, { data });
  if (res.status() !== 201) {
    throw new Error(`POST ${path} -> ${res.status()}: ${await res.text()}`);
  }
  return (await res.json()).result;
}

test('creates an agent config and returns the flat object (no apiKey)', async ({
  request,
}) => {
  await seedUserAndLogin(request);

  const result = await createConfig(request, '/v1/agent-config', {
    provider: 'openai',
    model: FAKE_LLM_MODEL,
    baseUrl: FAKE_LLM_BASE_URL,
    apiKey: FAKE_LLM_API_KEY,
    maxSteps: 5,
    name: 'E2E agent',
  });
  expect(result.provider).toBe('openai');
  expect(result.model).toBe(FAKE_LLM_MODEL);
  expect(result.baseUrl).toBe(FAKE_LLM_BASE_URL);
  expect(result.maxSteps).toBe(5);
  expect(result.name).toBe('E2E agent');
  // Flattened shape + secret redaction.
  expect(result.apiKey).toBeUndefined();
  expect(result.config).toBeUndefined();
  expect(result.credentials).toBeUndefined();
});

test('creates a rag config and returns the flat object (no apiKey)', async ({
  request,
}) => {
  await seedUserAndLogin(request);

  const result = await createConfig(request, '/v1/rag-config', {
    provider: 'openai',
    model: FAKE_LLM_MODEL,
    baseUrl: FAKE_LLM_BASE_URL,
    apiKey: FAKE_LLM_API_KEY,
    name: 'E2E rag',
  });
  expect(result.provider).toBe('openai');
  expect(result.model).toBe(FAKE_LLM_MODEL);
  expect(result.baseUrl).toBe(FAKE_LLM_BASE_URL);
  expect(result.name).toBe('E2E rag');
  expect(result.apiKey).toBeUndefined();
  expect(result.config).toBeUndefined();
  expect(result.credentials).toBeUndefined();
});

test('creates an embedding config and returns the flat object (no apiKey)', async ({
  request,
}) => {
  await seedUserAndLogin(request);

  const result = await createConfig(request, '/v1/embedding-config', {
    provider: 'openai',
    model: FAKE_LLM_MODEL,
    baseUrl: FAKE_LLM_BASE_URL,
    apiKey: FAKE_LLM_API_KEY,
    chunkSize: 1000,
    chunkOverlap: 150,
    name: 'E2E embedding',
  });
  expect(result.provider).toBe('openai');
  expect(result.model).toBe(FAKE_LLM_MODEL);
  expect(result.baseUrl).toBe(FAKE_LLM_BASE_URL);
  expect(result.chunkSize).toBe(1000);
  expect(result.chunkOverlap).toBe(150);
  // dimension is auto-detected from the provider's embedding (fake = 8).
  expect(result.dimension).toBe(FAKE_LLM_EMBEDDING_DIMENSION);
  expect(result.apiKey).toBeUndefined();
  expect(result.config).toBeUndefined();
  expect(result.credentials).toBeUndefined();
});
