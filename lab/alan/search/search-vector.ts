// Standalone copy of SearchService.searchVectorConfig and
// EmbeddingOpenSearchService.searchVector (both in
// backend/src/v1/search/search.service.ts and
// backend/src/v1/embedding-config/embedding-opensearch.service.ts), minus
// every layer around them - no NestJS, no auth, no
// EmbeddingConfigService/Postgres lookup (the config's provider/model/
// baseUrl are just read from .env instead). Embeds the query with the
// real OllamaEmbeddings class (same package the backend uses) and runs
// the same kNN query shape against the same embedding_chunks_{id} index,
// so this is vector search in isolation - no text engine, no RRF, no
// merge - to see exactly what the vector half of a hybrid search is
// contributing on its own.
//
// Only the 'ollama' provider is implemented here - that's what the real
// test config uses. See buildEmbeddings() in
// backend/src/v1/embedding-config/providers/build-embeddings.ts for the
// other provider branches if this ever needs more than that.
//
// Usage:
//   node --experimental-strip-types --env-file=.env search-vector.ts "<query>" [limit]
// or:
//   npm run vector -- "<query>" [limit]

import { Client } from '@opensearch-project/opensearch';
import { OllamaEmbeddings } from '@langchain/ollama';

const OPENSEARCH_HOST = process.env.OPENSEARCH_HOST;
const OPENSEARCH_PORT = process.env.OPENSEARCH_PORT || '9200';
const OPENSEARCH_USERNAME = process.env.OPENSEARCH_USERNAME;
const OPENSEARCH_PASSWORD = process.env.OPENSEARCH_PASSWORD;
const TEST_USER_ID = process.env.TEST_USER_ID;

const EMBEDDING_CONFIG_ID = process.env.EMBEDDING_CONFIG_ID;
const EMBEDDING_PROVIDER = process.env.EMBEDDING_PROVIDER;
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL;
const EMBEDDING_BASE_URL = process.env.EMBEDDING_BASE_URL;

// Same naming function as embeddingIndexName() in
// embedding-opensearch.service.ts - one physical index per embedding
// config, not shared.
const INDEX = `embedding_chunks_${EMBEDDING_CONFIG_ID}`;

function assertConfigured(): void {
  const missing: string[] = [];
  if (!OPENSEARCH_HOST) missing.push('OPENSEARCH_HOST');
  if (!OPENSEARCH_USERNAME) missing.push('OPENSEARCH_USERNAME');
  if (!OPENSEARCH_PASSWORD) missing.push('OPENSEARCH_PASSWORD');
  if (!TEST_USER_ID) missing.push('TEST_USER_ID');
  if (!EMBEDDING_CONFIG_ID) missing.push('EMBEDDING_CONFIG_ID');
  if (!EMBEDDING_MODEL) missing.push('EMBEDDING_MODEL');

  if (missing.length > 0) {
    console.error(`Missing required .env values: ${missing.join(', ')}`);
    console.error('Copy .env.example to .env and fill it in.');
    process.exit(1);
  }

  if (EMBEDDING_PROVIDER !== 'ollama') {
    console.error(
      `Only EMBEDDING_PROVIDER=ollama is implemented in this script, got "${EMBEDDING_PROVIDER}".`,
    );
    console.error(
      'See buildEmbeddings() in backend/src/v1/embedding-config/providers/build-embeddings.ts to add another provider branch here.',
    );
    process.exit(1);
  }
}

// Copied verbatim from OpenSearchService's constructor
// (opensearch.module.ts).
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

// Copied verbatim from buildEmbeddings()'s 'ollama' branch
// (build-embeddings.ts).
function buildEmbeddings(): OllamaEmbeddings {
  return new OllamaEmbeddings({
    baseUrl: EMBEDDING_BASE_URL,
    model: EMBEDDING_MODEL,
  });
}

// Copied verbatim from EmbeddingOpenSearchService.searchVector's `request`
// object (embedding-opensearch.service.ts) - same index, same knn query
// shape (field name nested inside `query.knn`, filter inside that same
// per-field object for efficient lucene-engine filtering), same userId
// filter. No `num_candidates` - that's an Elasticsearch-only concept;
// OpenSearch controls recall via the index's method.parameters (ef_search)
// set at provision time instead, not a per-query knob.
function buildRequest(queryVector: number[], k: number): Record<string, any> {
  return {
    index: INDEX,
    body: {
      size: k,
      query: {
        knn: {
          vector: {
            vector: queryVector,
            k,
            filter: { bool: { filter: [{ term: { userId: TEST_USER_ID } }] } },
          },
        },
      },
    },
  };
}

function printResults(query: string, response: any): void {
  console.log(`Query: "${query}"`);
  console.log(`Index: ${INDEX}`);
  console.log(`Total hits: ${response.hits.hits.length}`);
  console.log('');

  if (response.hits.hits.length === 0) {
    console.log('(no results)');
    return;
  }

  // Dedupe by contentId the same way searchVectorConfig does - a single
  // document can match on more than one chunk.
  const seen = new Set<string>();
  let rank = 0;

  for (const hit of response.hits.hits) {
    const source = hit._source as Record<string, any>;
    if (seen.has(source.contentId)) {
      continue;
    }
    seen.add(source.contentId);
    rank += 1;

    console.log(
      `${rank}. [score ${hit._score?.toFixed(4)}] contentId=${source.contentId} chunk=${source.chunkIndex}`,
    );
    console.log(
      `   chunkText: ${String(source.chunkText).replace(/\s+/g, ' ').trim().slice(0, 200)}`,
    );
    console.log('');
  }
}

async function main(): Promise<void> {
  assertConfigured();

  const query = process.argv[2];
  if (!query) {
    console.error('Usage: search-vector.ts "<query>" [limit]');
    process.exit(1);
  }
  const limit = Number(process.argv[3]) || 10;

  const embeddings = buildEmbeddings();
  const queryVector = await embeddings.embedQuery(query);

  const client = buildClient();
  const request = buildRequest(queryVector, limit);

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
