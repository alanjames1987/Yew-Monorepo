import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { newOpenSearchClient } from '../lib/opensearch-client';
import { chunkText } from '../lib/chunk-text';
import { extractEntities, lastPathSegment } from '../lib/entity-extraction';

// Matches CONTENT_CHUNKS_INDEX in
// backend/src/v1/search/chunking/content-chunk-opensearch.service.ts -
// must stay in sync with that constant's derivation.
const CONTENT_CHUNKS_INDEX = `${env.openSearchIndex}_chunks_alias`;

const PROSE_CHUNK_SIZE = 2000;
const PROSE_CHUNK_OVERLAP = 200;
const MAX_BATCH_BYTES = 2 * 1024 * 1024; // same 413-avoidance as copy-from-user.ts/reindex-from-postgres.ts

interface ContentRow {
  id: string;
  user_id: string;
  user_integration_id: string;
  integration_domain: string;
  content: Record<string, any>;
  searchable_text: string | null;
}

type ChunkType = 'prose' | 'email' | 'phone' | 'url' | 'address' | 'title' | 'source-segment';

interface ChunkDoc {
  contentId: string;
  userId: string;
  userIntegrationId: string;
  integrationDomain: string;
  chunkType: ChunkType;
  chunkIndex: number;
  chunkStart: number;
  chunkEnd: number;
  chunkText: string;
}

function docId(contentId: string, chunkType: ChunkType, chunkIndex: number): string {
  return `${contentId}:${chunkType}:${chunkIndex}`;
}

/**
 * Populates the BM25 chunk index (prose windows + extracted entities) for
 * content ALREADY in Postgres - the live write path
 * (ContentChunkIndexerService, wired into ContentReconciliationService)
 * only chunks NEW/updated content going forward, so existing rows need
 * this one-time backfill to be queryable via the new chunk-based search
 * path. Mirrors backend/src/v1/search/chunking/content-chunk-indexer.service.ts's
 * logic exactly (see lib/entity-extraction.ts and lib/chunk-text.ts for
 * the duplicated pure functions) - same text-source priority
 * (searchableText over content.body), same per-chunk-type independent
 * chunkIndex counters, same deterministic doc id scheme so re-running
 * this is idempotent (overwrites in place, never duplicates).
 *
 * Usage: ts-node backfill-content-chunks.ts [userId] [domain]
 *   userId defaults to the test user; domain optionally restricts to one
 *   integration domain (e.g. "gmail").
 */
function buildChunkDocs(row: ContentRow): ChunkDoc[] {
  const text = row.searchable_text || row.content?.body || '';
  if (!text.trim()) return [];

  const base = {
    contentId: row.id,
    userId: row.user_id,
    userIntegrationId: row.user_integration_id,
    integrationDomain: row.integration_domain,
  };

  const proseDocs: ChunkDoc[] = chunkText(text, PROSE_CHUNK_SIZE, PROSE_CHUNK_OVERLAP).map((chunk) => ({
    ...base,
    chunkType: 'prose' as ChunkType,
    chunkIndex: chunk.chunkIndex,
    chunkStart: chunk.chunkStart,
    chunkEnd: chunk.chunkEnd,
    chunkText: chunk.chunkText,
  }));

  const nextIndexByType = new Map<ChunkType, number>();
  const entityDocs: ChunkDoc[] = extractEntities(text).map((entity) => {
    const chunkIndex = nextIndexByType.get(entity.type) ?? 0;
    nextIndexByType.set(entity.type, chunkIndex + 1);
    return {
      ...base,
      chunkType: entity.type as ChunkType,
      chunkIndex,
      chunkStart: entity.start,
      chunkEnd: entity.end,
      chunkText: entity.value,
    };
  });

  const title = row.content?.title;
  const titleDocs: ChunkDoc[] =
    title && String(title).trim()
      ? [
          {
            ...base,
            chunkType: 'title' as ChunkType,
            chunkIndex: 0,
            chunkStart: 0,
            chunkEnd: String(title).length,
            chunkText: String(title),
          },
        ]
      : [];

  const segment = lastPathSegment(row.content?.source || '');
  const sourceDocs: ChunkDoc[] = segment
    ? [
        {
          ...base,
          chunkType: 'source-segment' as ChunkType,
          chunkIndex: 0,
          chunkStart: 0,
          chunkEnd: segment.length,
          chunkText: segment,
        },
      ]
    : [];

  return [...proseDocs, ...entityDocs, ...titleDocs, ...sourceDocs];
}

async function main() {
  const userId = process.argv[2] || env.testUserId;
  const domain = process.argv[3];
  if (!userId) {
    throw new Error('No userId given and TEST_USER_ID is not set in .env');
  }

  const pg = newPostgresClient();
  await pg.connect();
  const os = newOpenSearchClient();

  const { rows } = await pg.query<ContentRow>(
    domain
      ? `SELECT id, user_id, user_integration_id, integration_domain, content, searchable_text
         FROM user_integration_content WHERE user_id = $1 AND integration_domain = $2 AND deleted_at IS NULL`
      : `SELECT id, user_id, user_integration_id, integration_domain, content, searchable_text
         FROM user_integration_content WHERE user_id = $1 AND deleted_at IS NULL`,
    domain ? [userId, domain] : [userId],
  );

  console.log(`Chunking ${rows.length} rows for user ${userId}${domain ? ` (domain=${domain})` : ''} into ${CONTENT_CHUNKS_INDEX}...`);

  let totalChunks = 0;
  let processedRows = 0;
  let pendingDocs: ChunkDoc[] = [];
  let pendingBytes = 0;

  async function flush() {
    if (pendingDocs.length === 0) return;
    const bulkBody = pendingDocs.flatMap((doc) => [
      { index: { _index: CONTENT_CHUNKS_INDEX, _id: docId(doc.contentId, doc.chunkType, doc.chunkIndex) } },
      { ...doc, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    ]);
    const res: any = await os.bulk({ body: bulkBody });
    if (res.body?.errors) {
      const firstError = res.body.items.find((i: any) => i.index?.error);
      throw new Error(`OpenSearch bulk chunk write had errors: ${JSON.stringify(firstError)}`);
    }
    totalChunks += pendingDocs.length;
    pendingDocs = [];
    pendingBytes = 0;
  }

  for (const row of rows) {
    const docs = buildChunkDocs(row);
    for (const doc of docs) {
      const docBytes = JSON.stringify(doc).length;
      if (pendingDocs.length && pendingBytes + docBytes > MAX_BATCH_BYTES) {
        await flush();
      }
      pendingDocs.push(doc);
      pendingBytes += docBytes;
    }
    processedRows++;
    if (processedRows % 100 === 0) {
      console.log(`  processed ${processedRows}/${rows.length} rows (${totalChunks + pendingDocs.length} chunks so far)`);
    }
  }
  await flush();

  console.log(`Done. ${processedRows} rows -> ${totalChunks} chunk documents.`);
  await pg.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
