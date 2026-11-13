// Direct OpenSearch access for search tests - the search page reads results
// from OpenSearch, so a functional search test must seed a content document
// there (in addition to the Postgres row). Raw HTTP to avoid a client
// dependency; the CI OpenSearch service has security disabled (no auth).

const OS_BASE = `http://${process.env.OPENSEARCH_HOST ?? 'localhost'}:${
  process.env.OPENSEARCH_PORT ?? '9200'
}`;

// Matches the alias the content migration creates:
// `${OPENSEARCH_INDEX || 'user_integration_content'}_alias`.
const CONTENT_ALIAS = `${
  process.env.OPENSEARCH_INDEX || 'user_integration_content'
}_alias`;

export interface SearchContentDoc {
  userId: string;
  userIntegrationId: string;
  integrationDomain?: string;
  title: string;
  body: string;
  source?: string;
}

// Index one content document so the search query can find it. Mirrors the
// shape search.service.ts filters/queries (userId keyword, searchableText,
// content.title/body). refresh=true makes it immediately searchable.
export async function indexSearchContent(doc: SearchContentDoc): Promise<void> {
  const now = new Date().toISOString();
  const body = {
    userId: doc.userId,
    userIntegrationId: doc.userIntegrationId,
    integrationDomain: doc.integrationDomain ?? 'crawler',
    content: {
      title: doc.title,
      body: doc.body,
      source: doc.source ?? 'https://example.com/seed',
      metadata: {},
      identities: [],
    },
    searchableText: `${doc.title} ${doc.body}`,
    contentSize: doc.body.length,
    externalId: `seed-${doc.userIntegrationId}`,
    externalTimestamp: now,
    createdAt: now,
    updatedAt: now,
  };
  const res = await fetch(`${CONTENT_ALIAS_URL()}/_doc?refresh=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`OpenSearch index failed: ${res.status} ${await res.text()}`);
  }
}

// Delete every content doc from the alias. Serial tests (workers: 1) share
// the index, so match_all is safe and keeps search tests atomic alongside
// Postgres's clearDatabase. Ignores a missing index.
export async function clearSearchContent(): Promise<void> {
  try {
    await fetch(
      `${CONTENT_ALIAS_URL()}/_delete_by_query?refresh=true&conflicts=proceed&ignore_unavailable=true`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: { match_all: {} } }),
      },
    );
  } catch {
    // index may not exist yet - nothing to clear
  }
}

function CONTENT_ALIAS_URL(): string {
  return `${OS_BASE}/${CONTENT_ALIAS}`;
}
