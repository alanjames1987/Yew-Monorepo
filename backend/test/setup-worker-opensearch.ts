import { workerIndexPrefix } from './worker-databases';

// e2e only: each worker's own OpenSearch indexes. See worker-databases.ts.
process.env.OPENSEARCH_INDEX = workerIndexPrefix(
  process.env.OPENSEARCH_INDEX || 'user_integration_content',
  process.env.JEST_WORKER_ID || 1,
);
