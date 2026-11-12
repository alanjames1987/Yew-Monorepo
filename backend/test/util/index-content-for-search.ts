import { INestApplication } from '@nestjs/common';

import { OpenSearchContentService } from '../../src/v1/user-integration-content/opensearch-content.service';
import { ContentChunkIndexerService } from '../../src/v1/search/chunking/content-chunk-indexer.service';
import { UserIntegrationContent } from '../../src/v1/user-integration-content/user-integration-content.service';
import { USER_INTEGRATION_CONTENT_INDEX } from '../../src/v1/user-integration-content/opensearch-content.service';
import { CONTENT_CHUNKS_INDEX } from '../../src/v1/search/chunking/content-chunk-opensearch.service';

// Only ContentReconciliationService's real poll pipeline indexes content
// into OpenSearch (see content-reconciliation.service.ts) - saving a
// UserIntegrationContent row directly via the repository, the way every
// search e2e fixture does, never reaches that pipeline, so the row would
// otherwise exist in Postgres but be invisible to GET /v1/search (which
// always queries OpenSearch now - see Trello card QYTBsIfA, which removed
// the Postgres full-text fallback that used to make this a non-issue for
// test fixtures). Call this right after saving fixture content that a
// test expects a search to find.
//
// Forces an immediate index refresh rather than relying on OpenSearch's
// own near-real-time (~1s) refresh interval, so a search immediately
// after this call is deterministic instead of occasionally flaky.
export async function indexContentForSearch(
  app: INestApplication,
  content: UserIntegrationContent,
): Promise<void> {
  const openSearchContentService = app.get(OpenSearchContentService);
  const contentChunkIndexerService = app.get(ContentChunkIndexerService);

  await Promise.all([
    openSearchContentService.indexOne(content),
    contentChunkIndexerService.indexOne(content),
  ]);

  const client = app.get('OPENSEARCH_CLIENT');
  await client.indices.refresh({
    index: `${USER_INTEGRATION_CONTENT_INDEX},${CONTENT_CHUNKS_INDEX}`,
  });
}

// App.clearDatabase() (test/util/app.module.ts) only TRUNCATEs Postgres
// tables - it has no idea OpenSearch exists, so documents indexed via
// indexContentForSearch() above would otherwise persist across every
// `it()` block in a file (these tests don't recreate the Nest app per
// test, only per file), leaking one test's fixture content into the
// next test's result counts. Call this in the same afterEach/beforeEach
// that already calls App.clearDatabase(), in any file that uses
// indexContentForSearch().
export async function clearSearchIndices(app: INestApplication): Promise<void> {
  const client = app.get('OPENSEARCH_CLIENT');
  const index = `${USER_INTEGRATION_CONTENT_INDEX},${CONTENT_CHUNKS_INDEX}`;

  await client.deleteByQuery({
    index,
    body: { query: { match_all: {} } },
    refresh: true,
  });
}
