import { Client } from 'pg';
import type { Page } from '@playwright/test';

import { BACKEND_URL } from './database';
import {
  FAKE_LLM_MODEL,
  FAKE_LLM_BASE_URL,
  FAKE_LLM_API_KEY,
} from './fake-llm-server';

// The organization a user joined first, as SQL for their id in $1: where
// their seeded rows go, since every row of theirs belongs to one (Trello
// ejNdM3Ei), and where the app opens for them.
export const FIRST_ORGANIZATION = `(SELECT organization_id FROM organization_user
  WHERE user_id = $1 ORDER BY created_at, organization_id LIMIT 1)`;

// Data-setup helpers for UI tests. These create preconditions (via direct
// Postgres or the API) so a test can then exercise and assert the UI. They
// are NOT the thing under test.

// Seed a user_integration owned by userId. Columns other than
// user_id/integration_domain/name default (credentials/config/status/
// sync_status/poll_interval). Returns the new row id.
export async function seedUserIntegration(
  db: Client,
  userId: string,
  opts: { domain?: string; name?: string } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO "user_integration"
       (user_id, organization_id, integration_domain, name)
     VALUES ($1, ${FIRST_ORGANIZATION}, $2, $3)
     RETURNING id`,
    [userId, opts.domain ?? 'crawler', opts.name ?? 'My Crawler'],
  );
  return rows[0].id;
}

// Seed an extra (non-current) session row for userId so the UI can list and
// delete it. session_id is any unique string; expires_at is required.
export async function seedUserSession(
  db: Client,
  userId: string,
  opts: { sessionId?: string; ipAddress?: string; userAgent?: string } = {},
): Promise<void> {
  await db.query(
    `INSERT INTO "user_session" (session_id, user_id, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '7 days')`,
    [
      opts.sessionId ?? 'seeded-session-1',
      userId,
      opts.ipAddress ?? '203.0.113.9',
      opts.userAgent ?? 'Seeded Device',
    ],
  );
}

// Seed a content row (Postgres only) for an integration. For search tests
// the doc must ALSO be indexed in OpenSearch (see util/opensearch.ts).
export async function seedContent(
  db: Client,
  userId: string,
  userIntegrationId: string,
  opts: { title?: string; body?: string; domain?: string } = {},
): Promise<string> {
  const title = opts.title ?? 'Seeded Document';
  const body = opts.body ?? 'seeded searchable body text';
  const content = {
    title,
    body,
    source: 'https://example.com/seed',
    metadata: {},
    identities: [],
  };
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO "user_integration_content"
       (user_id, user_integration_id, integration_domain, content, searchable_text)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      userId,
      userIntegrationId,
      opts.domain ?? 'crawler',
      JSON.stringify(content),
      `${title} ${body}`,
    ],
  );
  return rows[0].id;
}

// Mark the first-run tutorial as skipped for userId, so its overlay doesn't
// cover the page in a test that clicks into page content (App.svelte starts
// it for any user without a status row).
export async function skipFirstRunTutorial(
  db: Client,
  userId: string,
): Promise<void> {
  await db.query(
    `INSERT INTO "tutorial_status"
       (user_id, organization_id, tutorial_name, status)
     VALUES ($1, ${FIRST_ORGANIZATION}, 'firstTimeSetup', 'skipped')`,
    [userId],
  );
}

// Seed an oauth_client + oauth_consent for userId so the consent page lists
// a token to revoke. Returns the consent id.
export async function seedOAuthConsent(
  db: Client,
  userId: string,
  clientName = 'Test MCP Client',
  clientId = 'test-client-1',
): Promise<string> {
  const { rows: clientRows } = await db.query<{ id: string }>(
    `INSERT INTO "oauth_client"
       (client_id, client_name, redirect_uris)
     VALUES ($1, $2, $3) RETURNING id`,
    [
      clientId,
      clientName,
      JSON.stringify(['https://app.canknowpy.com/#/oauth-register']),
    ],
  );
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO "oauth_consent"
       (user_id, organization_id, oauth_client_id, scope)
     VALUES ($1, ${FIRST_ORGANIZATION}, $2, $3) RETURNING id`,
    [userId, clientRows[0].id, JSON.stringify([])],
  );
  return rows[0].id;
}

// The id of the default organization, which every test user is in.
export async function defaultOrganizationId(page: Page): Promise<string> {
  const res = await page.request.get(`${BACKEND_URL}/v1/organization`);
  if (!res.ok()) {
    throw new Error(`list organizations failed: ${res.status()}`);
  }
  const { results } = await res.json();
  const organization = results.find((o: any) => o.isDefault);
  if (!organization) {
    throw new Error('no default organization');
  }
  return organization.id;
}

// Create a config via its API (setup only), pointing at the fake LLM server
// so the backend's on-create validation passes. It goes in the default
// organization unless overrides say otherwise. page.request carries the
// session cookie, so call after login.
export async function createConfigViaApi(
  page: Page,
  kind: 'agent-config' | 'rag-config' | 'embedding-config',
  overrides: Record<string, unknown> = {},
): Promise<any> {
  const { organizationId = await defaultOrganizationId(page), ...fields } =
    overrides;
  // The organization goes in the address, never the body (Trello ejNdM3Ei)
  const res = await page.request.post(
    `${BACKEND_URL}/v1/${kind}?organizationId=${organizationId}`,
    {
      data: {
        provider: 'openai',
        model: FAKE_LLM_MODEL,
        baseUrl: FAKE_LLM_BASE_URL,
        apiKey: FAKE_LLM_API_KEY,
        ...fields,
      },
    },
  );
  if (res.status() !== 201) {
    throw new Error(`seed ${kind} failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()).result;
}

// Its owner shares an integration with the default organization's Main
// team, which every test user is on, so they can see it (Trello pdbQfza6):
// nothing of someone else's integration shows otherwise.
export async function shareWithMain(
  db: Client,
  userIntegrationId: string,
): Promise<void> {
  await db.query(
    `INSERT INTO team_user_integration (team_id, user_integration_id)
     SELECT t.id, $1 FROM team t
     JOIN organization o ON o.id = t.organization_id
     WHERE o.is_default AND t.is_default
     ON CONFLICT DO NOTHING`,
    [userIntegrationId],
  );
}
