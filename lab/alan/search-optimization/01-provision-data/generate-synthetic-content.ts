import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { Client } from 'pg';
import { getChatModel, extractText } from '../lib/langchain-client';
import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { newOpenSearchClient, INDEX } from '../lib/opensearch-client';
import { getOrCreateTestIntegration } from '../lib/test-integration';

const FTP_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'synthetic-ftp-file.md'), 'utf8');
const CALENDAR_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'synthetic-calendar-event.md'), 'utf8');

const FTP_KINDS = [
  'an invoice',
  'a signed contract',
  'internal meeting notes',
  'a status report',
  'a receipt',
  'a technical specification document',
  'a project proposal',
  'an expense reimbursement form',
];

const CALENDAR_KINDS = [
  'a 1:1 check-in meeting',
  'a team standup',
  'a candidate interview',
  'a doctor appointment',
  'a project kickoff meeting',
  'a reminder for a personal errand',
  'a client call',
];

async function generateFtpFile(variationHint: string): Promise<string> {
  const model = await getChatModel('generation');
  const prompt = FTP_PROMPT.replace('{{variation_hint}}', `Write ${variationHint}.`);
  const response = await model.invoke(prompt);
  // Same fence-stripping as generateCalendarEvent() below - the model
  // wraps output in a ``` code block despite the prompt asking for raw
  // text only, often enough that it needs handling, not just hoping.
  return extractText(response).trim().replace(/^```\w*\s*|```$/g, '').trim();
}

interface SyntheticCalendarEvent {
  title: string;
  description: string;
  organizerName: string;
  organizerEmail: string;
  attendees: Array<{ name: string; email: string }>;
}

async function generateCalendarEvent(variationHint: string): Promise<SyntheticCalendarEvent> {
  const model = await getChatModel('generation');
  const prompt = CALENDAR_PROMPT.replace('{{variation_hint}}', `This is ${variationHint}.`);
  const response = await model.invoke(prompt);
  // Models sometimes wrap JSON in a fenced code block despite the prompt
  // asking for raw JSON only - strip that before parsing rather than
  // failing the whole batch on one malformed response.
  const text = extractText(response).trim().replace(/^```json\s*|```$/g, '');
  return JSON.parse(text);
}

/**
 * Builds the SAME BaseContent shape the real FTP integration's toContent()
 * produces (backend/src/integration/ftp/src/main.ts) - title/body/source/
 * metadata/identities, so this is indistinguishable from real ingested
 * content as far as search.service.ts is concerned.
 */
function buildFtpContentRow(body: string, index: number) {
  const kind = FTP_KINDS[index % FTP_KINDS.length].replace(/^an? /, '').replace(/\s+/g, '-');
  const filename = `${kind}-${String(index).padStart(4, '0')}.txt`;
  const sourcePath = `/synthetic/${filename}`;

  const content = {
    title: filename,
    body,
    source: sourcePath,
    metadata: {
      path: sourcePath,
      size: body.length,
      modifiedDate: new Date().toISOString(),
      mimeType: 'text/plain',
      encoding: 'utf8',
      diff: null,
    },
    identities: [] as Array<{ value: string; role: string }>,
  };

  // Matches FtpIntegration.toSearchableText() exactly: title/body + source.
  const searchableText = [content.title, content.body, content.source].filter(Boolean).join(' ').trim().substring(0, 50000);

  return { content, externalId: sourcePath, searchableText };
}

/**
 * Builds the SAME BaseContent shape the real Google Calendar integration's
 * toContent() produces (backend/src/integration/google-calendar/src/main.ts) -
 * including the same bug class as Gmail's "Scott Axel" issue (display
 * names only end up in searchableText via toSearchableText's override, not
 * in content.identities, which only ever gets lowercased emails) -
 * deliberately faithful to real current behavior, not an idealized version,
 * since the eval needs to measure against what actually happens today.
 */
function buildCalendarContentRow(event: SyntheticCalendarEvent, index: number) {
  const start = new Date(Date.now() + index * 86400000);
  const end = new Date(start.getTime() + 60 * 60000);
  const eventId = randomUUID();

  const organizer = { email: event.organizerEmail.toLowerCase(), displayName: event.organizerName };
  const attendees = event.attendees.map((a) => ({
    email: a.email.toLowerCase(),
    displayName: a.name,
    responseStatus: 'accepted',
    optional: false,
    organizer: false,
  }));

  const identities = [
    { value: organizer.email, role: 'organizer' },
    ...attendees.map((a) => ({ value: a.email, role: 'participant' })),
  ];

  const body = [`${start.toISOString()} - ${end.toISOString()}`, event.description].filter(Boolean).join('\n');

  const content = {
    title: event.title,
    body,
    source: '',
    identities,
    metadata: {
      calendarId: 'synthetic',
      eventId,
      iCalUID: null,
      status: 'confirmed',
      visibility: null,
      start: { dateTime: start.toISOString() },
      end: { dateTime: end.toISOString() },
      allDay: false,
      organizer,
      creator: organizer,
      attendees,
      recurringEventId: null,
    },
  };

  const people = [organizer.displayName, organizer.email, ...attendees.flatMap((a) => [a.displayName, a.email])];
  const searchableText = [content.title, content.body, ...people].filter(Boolean).join(' ').trim();

  return { content, externalId: `synthetic-calendar:${eventId}`, searchableText };
}

async function insertBatch(
  pg: Client,
  os: ReturnType<typeof newOpenSearchClient>,
  domain: string,
  testIntegrationId: string,
  rows: Array<{ content: Record<string, unknown>; externalId: string; searchableText: string }>,
) {
  const COLS_PER_ROW = 8;
  const values: unknown[] = [];
  const placeholders = rows
    .map((r, idx) => {
      const id = randomUUID();
      const base = idx * COLS_PER_ROW;
      values.push(id, env.testUserId, testIntegrationId, domain, JSON.stringify(r.content), r.externalId, new Date(), r.searchableText);
      return `(${Array.from({ length: COLS_PER_ROW }, (_, c) => `$${base + c + 1}`).join(', ')})`;
    })
    .join(', ');

  await pg.query(
    `INSERT INTO user_integration_content
       (id, user_id, user_integration_id, integration_domain, content, external_id, external_timestamp, searchable_text)
     VALUES ${placeholders}`,
    values,
  );

  const bulkBody = rows.flatMap((r, idx) => [
    { index: { _index: INDEX, _id: String(values[idx * COLS_PER_ROW]) } },
    {
      userId: env.testUserId,
      userIntegrationId: testIntegrationId,
      integrationDomain: domain,
      content: r.content,
      externalId: r.externalId,
      externalTimestamp: new Date().toISOString(),
      searchableText: r.searchableText,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ]);
  await os.bulk({ body: bulkBody });
}

/**
 * Generates synthetic content via LangChain and writes it directly to
 * Postgres + OpenSearch with the exact shape the real FTP/Calendar
 * integrations produce - NOT through an actual FTP server upload or a
 * real Google OAuth calendar connection. Calendar's real ingestion path is
 * genuinely infeasible without a real connected Google account; FTP's is
 * technically possible (basic-ftp + the ftp-srv devDependency already in
 * the backend) but adds real infra (a running test FTP server) for
 * marginal realism gain over matching toContent()'s shape exactly. First
 * pass, not a perfect pass - revisit if the structural match proves
 * insufficient.
 */
async function main() {
  env.requireTestUser();
  const domain = process.argv[2];
  const count = Number(process.argv[3]) || 100;
  if (domain !== 'ftp' && domain !== 'google-calendar') {
    throw new Error('Usage: ts-node generate-synthetic-content.ts <ftp|google-calendar> <count>');
  }

  const pg = newPostgresClient();
  await pg.connect();
  const os = newOpenSearchClient();
  const testIntegrationId = await getOrCreateTestIntegration(pg, domain);
  console.log(`Using test-user integration ${testIntegrationId} for ${domain}`);

  // FTP filenames are deterministic by index (invoice-0000.txt, ...) -
  // re-running from 0 collides with a prior run's rows on the same unique
  // constraint copy-from-user.ts also respects. Offset from how many
  // already exist so re-running always appends, never collides. Calendar
  // doesn't need this (externalId already includes a fresh random uuid
  // per event), but offsetting its index too keeps date-per-index
  // generation (buildCalendarContentRow) spreading forward in time
  // instead of re-using the same date range on every run.
  const { rows: existingCountRows } = await pg.query(
    `SELECT count(*) FROM user_integration_content WHERE user_integration_id = $1`,
    [testIntegrationId],
  );
  const startIndex = Number(existingCountRows[0].count);
  console.log(`${startIndex} already exist for this integration - starting from index ${startIndex}`);

  // Concurrency so a multi-thousand-item run doesn't take one LLM round
  // trip at a time, and per-item try/catch so one bad response (rate
  // limit, malformed JSON, transient network blip) doesn't kill a run
  // that might be hours into unattended progress - both became necessary
  // the moment this stopped being a 3-item smoke test.
  const CONCURRENCY = 16;
  const BATCH_SIZE = 25;
  let batch: Array<{ content: Record<string, unknown>; externalId: string; searchableText: string }> = [];
  let failures = 0;

  async function generateOne(i: number) {
    try {
      if (domain === 'ftp') {
        const kind = FTP_KINDS[i % FTP_KINDS.length];
        const body = await generateFtpFile(kind);
        return buildFtpContentRow(body, i);
      }
      const kind = CALENDAR_KINDS[i % CALENDAR_KINDS.length];
      const event = await generateCalendarEvent(kind);
      return buildCalendarContentRow(event, i);
    } catch (err) {
      console.error(`  [skip] index ${i}: ${err instanceof Error ? err.message : err}`);
      return null;
    }
  }

  for (let chunkStart = 0; chunkStart < count; chunkStart += CONCURRENCY) {
    const chunkSize = Math.min(CONCURRENCY, count - chunkStart);
    const results = await Promise.all(
      Array.from({ length: chunkSize }, (_, k) => generateOne(startIndex + chunkStart + k)),
    );
    for (const r of results) {
      if (r) batch.push(r);
      else failures++;
    }

    const attempted = chunkStart + chunkSize;
    if (batch.length >= BATCH_SIZE || attempted >= count) {
      if (batch.length) await insertBatch(pg, os, domain, testIntegrationId, batch);
      console.log(`  ${attempted}/${count} attempted, ${failures} failed so far`);
      batch = [];
    }
  }

  await pg.end();
  console.log(`Done. ${failures}/${count} failed.`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

export { generateFtpFile, generateCalendarEvent };
