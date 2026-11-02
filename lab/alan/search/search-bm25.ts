// Standalone copy of SearchService.searchOpenSearch's query-building and
// execution (backend/src/v1/search/search.service.ts), minus every layer
// around it - no NestJS, no AuthorizationGuard/session, no DTOs, no
// ContextService/CustomLoggerService plumbing. The query body and client
// construction below are copied verbatim from that method and from
// opensearch.module.ts, not imported from them, so this can be edited
// freely while diagnosing/tuning without touching real backend code. Uses
// the real @opensearch-project/opensearch client (same package/version the
// backend uses), not a raw HTTP call, so this is as close to a one-to-one
// reproduction of what the backend actually sends as possible.
//
// Usage:
//   node --experimental-strip-types --env-file=.env search-bm25.ts "<query>" [limit]
// or:
//   npm run bm25 -- "<query>" [limit]

import { Client } from '@opensearch-project/opensearch';

const OPENSEARCH_HOST = process.env.OPENSEARCH_HOST;
const OPENSEARCH_PORT = process.env.OPENSEARCH_PORT || '9200';
const OPENSEARCH_USERNAME = process.env.OPENSEARCH_USERNAME;
const OPENSEARCH_PASSWORD = process.env.OPENSEARCH_PASSWORD;
const OPENSEARCH_INDEX = process.env.OPENSEARCH_INDEX;
const TEST_USER_ID = process.env.TEST_USER_ID;

// Same suffix the backend's USER_INTEGRATION_CONTENT_INDEX constant uses
// (opensearch-content.service.ts).
const INDEX = `${OPENSEARCH_INDEX}_alias`;

// Same boost tiers as search.service.ts's IDENTITY_BOOST_DEFAULT/
// IDENTITY_BOOST_EMAIL_SHAPED - placeholder starting points, not final.
const IDENTITY_BOOST_DEFAULT = 3;
const IDENTITY_BOOST_EMAIL_SHAPED = 6;

function isEmailShaped(query: string): boolean {
  return /\S+@\S+\.\S+/.test(query);
}

function assertConfigured(): void {
  const missing: string[] = [];
  if (!OPENSEARCH_HOST) missing.push('OPENSEARCH_HOST');
  if (!OPENSEARCH_USERNAME) missing.push('OPENSEARCH_USERNAME');
  if (!OPENSEARCH_PASSWORD) missing.push('OPENSEARCH_PASSWORD');
  if (!OPENSEARCH_INDEX) missing.push('OPENSEARCH_INDEX');
  if (!TEST_USER_ID) missing.push('TEST_USER_ID');

  if (missing.length > 0) {
    console.error(`Missing required .env values: ${missing.join(', ')}`);
    console.error('Copy .env.example to .env and fill it in.');
    process.exit(1);
  }
}

// Copied verbatim from OpenSearchService's constructor
// (opensearch.module.ts) - same protocol inference, same auth shape.
function buildClient(): Client {
  const protocol = OPENSEARCH_PORT === '443' ? 'https' : 'http';

  return new Client({
    node: `${protocol}://${OPENSEARCH_HOST}:${OPENSEARCH_PORT}`,
    ...(OPENSEARCH_USERNAME && OPENSEARCH_PASSWORD
      ? {
          auth: {
            username: OPENSEARCH_USERNAME,
            password: OPENSEARCH_PASSWORD,
          },
        }
      : {}),
  });
}

// Copied verbatim from SearchService.searchOpenSearch's `request` object
// (search.service.ts) - same index, same fields, same boost, same filter
// shape, same sort, same highlight config, same identities `should`
// clause.
function buildRequest(query: string, limit: number): Record<string, any> {
  return {
    index: INDEX,
    body: {
      from: 0,
      size: limit,
      query: {
        bool: {
          must: [
            {
              multi_match: {
                query,
                fields: ['content.title^5', 'searchableText', 'content.body'],
              },
            },
          ],
          should: [
            {
              nested: {
                path: 'content.identities',
                query: {
                  term: { 'content.identities.value': query.toLowerCase() },
                },
                boost: isEmailShaped(query)
                  ? IDENTITY_BOOST_EMAIL_SHAPED
                  : IDENTITY_BOOST_DEFAULT,
              },
            },
          ],
          filter: [{ term: { userId: TEST_USER_ID } }],
          must_not: [],
        },
      },
      sort: [
        { _score: { order: 'desc' } },
        { externalTimestamp: { order: 'desc' } },
      ],
      highlight: {
        number_of_fragments: 1,
        fragment_size: 200,
        no_match_size: 0,
        fields: {
          searchableText: {},
          'content.body': {},
        },
      },
    },
  };
}

function printResults(query: string, response: any): void {
  const total =
    typeof response.hits.total === 'number'
      ? response.hits.total
      : response.hits.total?.value ?? 0;

  console.log(`Query: "${query}"`);
  console.log(`Index: ${INDEX}`);
  console.log(`Total hits: ${total}`);
  console.log('');

  if (response.hits.hits.length === 0) {
    console.log('(no results)');
    return;
  }

  response.hits.hits.forEach((hit: any, index: number) => {
    const snippet =
      hit.highlight?.searchableText?.[0] ??
      hit.highlight?.['content.body']?.[0] ??
      '';

    console.log(
      `${index + 1}. [score ${hit._score?.toFixed(3)}] ${hit._source.content.title}`,
    );
    console.log(`   source: ${hit._source.content.source}`);
    console.log(`   timestamp: ${hit._source.externalTimestamp ?? 'null'}`);
    if (snippet) {
      console.log(`   snippet: ${snippet.replace(/\s+/g, ' ').trim()}`);
    }
    console.log('');
  });
}

async function main(): Promise<void> {
  assertConfigured();

  const query = process.argv[2];
  if (!query) {
    console.error('Usage: search-bm25.ts "<query>" [limit]');
    process.exit(1);
  }
  const limit = Number(process.argv[3]) || 10;

  const client = buildClient();
  const request = buildRequest(query, limit);

  try {
    // The OpenSearch client wraps every response in {body, statusCode,
    // headers} - unlike the Elasticsearch 8.x client this replaced, which
    // returned the body directly.
    const { body: response } = await client.search(request);
    printResults(query, response);
  } catch (error: any) {
    console.error('OpenSearch error:');
    console.error(error?.meta?.body ?? error);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('FATAL:', error instanceof Error ? error.message : error);
  process.exit(1);
});
