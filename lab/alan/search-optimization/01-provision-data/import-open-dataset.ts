import { randomUUID } from 'crypto';
import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { newOpenSearchClient, INDEX } from '../lib/opensearch-client';
import { getOrCreateTestIntegration } from '../lib/test-integration';

interface ImportRow {
  externalId: string;
  title: string;
  body: string;
  sourceUrl: string;
  sourceDataset: 'cuad' | 'ami';
}

/**
 * HF's datasets-server (used for AMI's row API) returned 502/503 during
 * testing - transient third-party infra flakiness, not something retrying
 * in-process can't ride out. CUAD's plain file-resolve URLs didn't show
 * this, but there's no cost to applying it everywhere.
 */
async function fetchWithRetry(url: string, attempts = 5): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    const delayMs = 2000 * 2 ** i;
    console.log(`  retrying ${url} in ${delayMs}ms (attempt ${i + 1}/${attempts}) - ${lastError}`);
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw lastError;
}

/**
 * Real, unmodified content from open datasets - no reshaping, no
 * synthetic rewriting. Title/body/source map straight from the dataset
 * because an FTP file can genuinely be anything (per the real QI-subtitles
 * example in this account) - the point isn't "realistic business
 * documents," it's real arbitrary files.
 */
async function fetchCuadFiles(): Promise<ImportRow[]> {
  const parts = ['Part_I', 'Part_II'];
  const rows: ImportRow[] = [];

  for (const part of parts) {
    const listRes = await fetchWithRetry(
      `https://huggingface.co/api/datasets/theatticusproject/cuad/tree/main/CUAD_v1/full_contract_txt/${part}`,
    );
    const files: Array<{ path: string }> = await listRes.json();

    for (const file of files) {
      const url = `https://huggingface.co/datasets/theatticusproject/cuad/resolve/main/${encodeURIComponent(file.path).replace(/%2F/g, '/')}`;
      const fileRes = await fetchWithRetry(url);
      const body = await fileRes.text();
      const title = file.path.split('/').pop()!;
      rows.push({ externalId: `cuad:${file.path}`, title, body, sourceUrl: url, sourceDataset: 'cuad' });
    }
    console.log(`  fetched ${rows.length} so far (after ${part})`);
  }

  return rows;
}

async function fetchAmiTranscripts(): Promise<ImportRow[]> {
  const rows: ImportRow[] = [];
  const splits = ['train', 'validation', 'test'];

  for (const split of splits) {
    let offset = 0;
    const length = 100;
    while (true) {
      const res = await fetchWithRetry(
        `https://datasets-server.huggingface.co/rows?dataset=TalTechNLP/AMIsum&config=full&split=${split}&offset=${offset}&length=${length}`,
      );
      const data: { rows: Array<{ row: { id: string; transcript: string } }> } = await res.json();
      if (!data.rows.length) break;

      for (const { row } of data.rows) {
        rows.push({
          externalId: `ami:${split}:${row.id}`,
          title: `AMI-meeting-${row.id}.txt`,
          body: row.transcript,
          sourceUrl: `https://huggingface.co/datasets/TalTechNLP/AMIsum`,
          sourceDataset: 'ami',
        });
      }
      offset += length;
      if (data.rows.length < length) break;
    }
  }

  return rows;
}

async function main() {
  env.requireTestUser();
  const source = process.argv[2];
  if (source !== 'cuad' && source !== 'ami') {
    throw new Error('Usage: ts-node import-open-dataset.ts <cuad|ami>');
  }

  console.log(`Fetching ${source}...`);
  const rows = source === 'cuad' ? await fetchCuadFiles() : await fetchAmiTranscripts();
  console.log(`Fetched ${rows.length} real documents from ${source}`);

  const pg = newPostgresClient();
  await pg.connect();
  const testIntegrationId = await getOrCreateTestIntegration(pg, 'ftp');
  console.log(`Using test-user integration ${testIntegrationId} for ftp`);

  const { rows: alreadyImportedRows } = await pg.query(
    `SELECT external_id FROM user_integration_content WHERE user_integration_id = $1 AND external_id IS NOT NULL`,
    [testIntegrationId],
  );
  const alreadyImported = new Set(alreadyImportedRows.map((r) => r.external_id));
  const toImport = rows.filter((r) => !alreadyImported.has(r.externalId));
  console.log(`${toImport.length} of ${rows.length} are new (rest already imported)`);

  const os = newOpenSearchClient();
  const BATCH_SIZE = 25;

  for (let i = 0; i < toImport.length; i += BATCH_SIZE) {
    const batch = toImport.slice(i, i + BATCH_SIZE);
    const COLS_PER_ROW = 10;
    const values: unknown[] = [];
    const placeholders = batch
      .map((r, idx) => {
        const id = randomUUID();
        const content = {
          title: r.title,
          body: r.body,
          source: r.sourceUrl,
          metadata: { sourceDataset: r.sourceDataset, realData: true },
          identities: [],
        };
        const searchableText = [content.title, content.body, content.source].filter(Boolean).join(' ').trim().substring(0, 50000);
        const base = idx * COLS_PER_ROW;
        values.push(
          id, env.testUserId, testIntegrationId, 'ftp', '1.0.0',
          JSON.stringify(content), Buffer.byteLength(r.body), r.externalId, new Date(), searchableText,
        );
        return `(${Array.from({ length: COLS_PER_ROW }, (_, c) => `$${base + c + 1}`).join(', ')})`;
      })
      .join(', ');

    await pg.query(
      `INSERT INTO user_integration_content
         (id, user_id, user_integration_id, integration_domain, integration_version, content, content_size, external_id, external_timestamp, searchable_text)
       VALUES ${placeholders}`,
      values,
    );

    const bulkBody = batch.flatMap((r, idx) => {
      const content = values[idx * COLS_PER_ROW + 5];
      return [
        { index: { _index: INDEX, _id: String(values[idx * COLS_PER_ROW]) } },
        {
          userId: env.testUserId,
          userIntegrationId: testIntegrationId,
          integrationDomain: 'ftp',
          content: JSON.parse(content as string),
          externalId: r.externalId,
          externalTimestamp: new Date().toISOString(),
          searchableText: values[idx * COLS_PER_ROW + 9],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];
    });
    await os.bulk({ body: bulkBody });

    console.log(`  imported ${Math.min(i + BATCH_SIZE, toImport.length)}/${toImport.length}`);
  }

  await pg.end();
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
