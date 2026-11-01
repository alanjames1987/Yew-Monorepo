// Standalone copy of SearchService.searchVectorConfig and
// EmbeddingElasticsearchService.searchVector (both in
// backend/src/v1/search/search.service.ts and
// backend/src/v1/embedding-config/embedding-elasticsearch.service.ts),
// minus every layer around them - no NestJS, no auth, no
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

import { Client } from '@elastic/elasticsearch';
import { OllamaEmbeddings } from '@langchain/ollama';

const ELASTICSEARCH_HOST = process.env.ELASTICSEARCH_HOST;
const ELASTICSEARCH_PORT = process.env.ELASTICSEARCH_PORT || '9200';
const ELASTICSEARCH_USERNAME = process.env.ELASTICSEARCH_USERNAME;
const ELASTICSEARCH_PASSWORD = process.env.ELASTICSEARCH_PASSWORD;
const TEST_USER_ID = process.env.TEST_USER_ID;

const EMBEDDING_CONFIG_ID = process.env.EMBEDDING_CONFIG_ID;
const EMBEDDING_PROVIDER = process.env.EMBEDDING_PROVIDER;
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL;
const EMBEDDING_BASE_URL = process.env.EMBEDDING_BASE_URL;

// Same naming function as embeddingIndexName() in
// embedding-elasticsearch.service.ts - one physical index per embedding
// config, not shared.
const INDEX = `embedding_chunks_${EMBEDDING_CONFIG_ID}`;

function assertConfigured(): void {
  const missing: string[] = [];
  if (!ELASTICSEARCH_HOST) missing.push('ELASTICSEARCH_HOST');
  if (!ELASTICSEARCH_USERNAME) missing.push('ELASTICSEARCH_USERNAME');
  if (!ELASTICSEARCH_PASSWORD) missing.push('ELASTICSEARCH_PASSWORD');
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

// Copied verbatim from ElasticsearchService's constructor
// (elasticsearch.module.ts).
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

// Copied verbatim from buildEmbeddings()'s 'ollama' branch
// (build-embeddings.ts).
function buildEmbeddings(): OllamaEmbeddings {
  return new OllamaEmbeddings({
    baseUrl: EMBEDDING_BASE_URL,
    model: EMBEDDING_MODEL,
  });
}

// Copied verbatim from EmbeddingElasticsearchService.searchVector's
// `request` object (embedding-elasticsearch.service.ts) - same index,
// same knn shape, same userId filter, same num_candidates heuristic.
function buildRequest(queryVector: number[], k: number): Record<string, any> {
  return {
    index: INDEX,
    knn: {
      field: 'vector',
      query_vector: queryVector,
      k,
      num_candidates: Math.max(k * 10, 50),
      filter: [{ term: { userId: TEST_USER_ID } }],
    },
    size: k,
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
