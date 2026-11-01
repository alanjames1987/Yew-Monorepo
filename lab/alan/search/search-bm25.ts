// Standalone copy of SearchService.searchElasticsearch's query-building
// and execution (backend/src/v1/search/search.service.ts), minus every
// layer around it - no NestJS, no AuthorizationGuard/session, no DTOs, no
// ContextService/CustomLoggerService plumbing. The query body and client
// construction below are copied verbatim from that method and from
// elasticsearch.module.ts, not imported from them, so this can be edited
// freely while diagnosing/tuning without touching real backend code. Uses
// the real @elastic/elasticsearch client (same package/version the
// backend uses), not a raw HTTP call, so this is as close to a one-to-one
// reproduction of what the backend actually sends as possible.
//
// Usage:
//   node --experimental-strip-types --env-file=.env search-bm25.ts "<query>" [limit]
// or:
//   npm run bm25 -- "<query>" [limit]

import { Client } from '@elastic/elasticsearch';

const ELASTICSEARCH_HOST = process.env.ELASTICSEARCH_HOST;
const ELASTICSEARCH_PORT = process.env.ELASTICSEARCH_PORT || '9200';
const ELASTICSEARCH_USERNAME = process.env.ELASTICSEARCH_USERNAME;
const ELASTICSEARCH_PASSWORD = process.env.ELASTICSEARCH_PASSWORD;
const ELASTICSEARCH_INDEX = process.env.ELASTICSEARCH_INDEX;
const TEST_USER_ID = process.env.TEST_USER_ID;

// Same suffix the backend's USER_INTEGRATION_CONTENT_INDEX constant uses
// (elasticsearch-content.service.ts) - on prod this resolves to the real,
// currently-broken bare index, not an actual alias (see
// plans/elasticsearch-relevance-tuning.md).
const INDEX = `${ELASTICSEARCH_INDEX}_alias`;

function assertConfigured(): void {
  const missing: string[] = [];
  if (!ELASTICSEARCH_HOST) missing.push('ELASTICSEARCH_HOST');
  if (!ELASTICSEARCH_USERNAME) missing.push('ELASTICSEARCH_USERNAME');
  if (!ELASTICSEARCH_PASSWORD) missing.push('ELASTICSEARCH_PASSWORD');
  if (!ELASTICSEARCH_INDEX) missing.push('ELASTICSEARCH_INDEX');
  if (!TEST_USER_ID) missing.push('TEST_USER_ID');

  if (missing.length > 0) {
    console.error(`Missing required .env values: ${missing.join(', ')}`);
    console.error('Copy .env.example to .env and fill it in.');
    process.exit(1);
  }
}

// Copied verbatim from ElasticsearchService's constructor
// (elasticsearch.module.ts) - same protocol inference, same auth shape.
function buildClient(): Client {
  const protocol = ELASTICSEARCH_PORT === '443' ? 'https' : 'http';

  return new Client({
    node: `${protocol}://${ELASTICSEARCH_HOST}:${ELASTICSEARCH_PORT}`,
    ...(ELASTICSEARCH_USERNAME && ELASTICSEARCH_PASSWORD
      ? {
          auth: {
            username: ELASTICSEARCH_USERNAME,
            password: ELASTICSEARCH_PASSWORD,
          },
        }
      : {}),
  });
}

// Copied verbatim from SearchService.searchElasticsearch's `request`
// object (search.service.ts) - same index, same fields, same boost, same
// filter shape, same sort, same highlight config.
function buildRequest(query: string, limit: number): Record<string, any> {
  return {
    index: INDEX,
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
    const response = await client.search(request);
    printResults(query, response);
  } catch (error: any) {
    console.error('Elasticsearch error:');
    console.error(error?.meta?.body ?? error);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('FATAL:', error instanceof Error ? error.message : error);
  process.exit(1);
});
