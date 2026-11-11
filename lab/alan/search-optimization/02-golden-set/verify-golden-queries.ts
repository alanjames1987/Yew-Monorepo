import * as fs from 'fs';
import * as path from 'path';
import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { getChatModel, extractText } from '../lib/langchain-client';

const DOCUMENT_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'verify-query-expected-match.md'), 'utf8');
const IDENTITY_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'verify-identity-query.md'), 'utf8');
const PENDING_PATH = path.join(__dirname, 'golden-set-pending.jsonl');
const GOLDEN_SET_PATH = path.join(__dirname, 'golden-set.jsonl');
const HELD_OUT_PATH = path.join(__dirname, 'held-out-set.jsonl');

// Held-out fraction per ticket step 2 - never looked at during loop
// iteration, only for a final sanity check.
const HELD_OUT_FRACTION = 0.2;
const VOTES = 3;

type QueryType = 'title' | 'body-detail' | 'sender-email' | 'sender-name';

interface PendingEntry {
  id: string;
  query: string;
  domain: string;
  queryType: QueryType;
  userIntegrationIds: string[];
  expectedResultIds: string[];
  sourceTitle?: string;
}

async function verifyOnce(prompt: string): Promise<boolean> {
  const model = await getChatModel('judge');
  const response = await model.invoke(prompt);
  return /VERDICT:\s*yes/i.test(extractText(response));
}

async function verifyDocumentEntry(pg: ReturnType<typeof newPostgresClient>, entry: PendingEntry): Promise<boolean> {
  const { rows } = await pg.query('SELECT content FROM user_integration_content WHERE id = $1', [entry.expectedResultIds[0]]);
  const title = rows[0]?.content?.title ?? entry.sourceTitle ?? '';
  const body = rows[0]?.content?.body ?? '';
  const prompt = DOCUMENT_PROMPT.replace('{{query}}', entry.query).replace('{{title}}', title).replace('{{bodyExcerpt}}', body.slice(0, 1000));
  const votes = await Promise.all(Array.from({ length: VOTES }, () => verifyOnce(prompt)));
  return votes.filter(Boolean).length > VOTES / 2;
}

async function verifyIdentityEntry(entry: PendingEntry): Promise<boolean> {
  // sourceTitle carries "identity:<email>" for these entries - see
  // generate-golden-queries.ts's generateIdentityQueries().
  const email = entry.sourceTitle?.replace('identity:', '') ?? '';
  const prompt = IDENTITY_PROMPT.replace('{{query}}', entry.query)
    .replace('{{email}}', email)
    .replace('{{displayName}}', entry.queryType === 'sender-name' ? '(see query)' : '(not used for this query)')
    .replace('{{docCount}}', String(entry.expectedResultIds.length));
  const votes = await Promise.all(Array.from({ length: VOTES }, () => verifyOnce(prompt)));
  return votes.filter(Boolean).length > VOTES / 2;
}

/**
 * The gate between generate-golden-queries.ts's raw output and the
 * committed golden/held-out sets - "the hardest part of this process" per
 * the ticket, so it gets an ensemble vote (VOTES independent judge calls,
 * majority required) rather than a single pass. Branches by queryType -
 * identity-style queries (sender-email/sender-name) expect a whole SET of
 * documents, so they can't be checked against one document's content the
 * way title/body-detail queries are.
 */
async function main() {
  env.requireTestUser();
  const pg = newPostgresClient();
  await pg.connect();

  const pending: PendingEntry[] = fs
    .readFileSync(PENDING_PATH, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

  const verified: PendingEntry[] = [];
  for (const entry of pending) {
    const isIdentity = entry.queryType === 'sender-email' || entry.queryType === 'sender-name';
    const pass = isIdentity ? await verifyIdentityEntry(entry) : await verifyDocumentEntry(pg, entry);
    console.log(`[${pass ? 'PASS' : 'FAIL'}] [${entry.queryType}] "${entry.query}"`);
    if (pass) verified.push(entry);
  }
  await pg.end();

  // Shuffle isn't available (Math.random banned in workflow scripts, but
  // this is a plain script, not a workflow - fine here) - simple split.
  const shuffled = verified.slice().sort(() => Math.random() - 0.5);
  const splitIndex = Math.floor(shuffled.length * (1 - HELD_OUT_FRACTION));
  const golden = shuffled.slice(0, splitIndex);
  const heldOut = shuffled.slice(splitIndex);

  const strip = (e: PendingEntry) => {
    const { sourceTitle, ...rest } = e;
    return rest;
  };
  fs.writeFileSync(GOLDEN_SET_PATH, golden.map((e) => JSON.stringify(strip(e))).join('\n') + '\n');
  fs.writeFileSync(HELD_OUT_PATH, heldOut.map((e) => JSON.stringify(strip(e))).join('\n') + '\n');

  const byType = new Map<string, number>();
  for (const e of verified) byType.set(e.queryType, (byType.get(e.queryType) ?? 0) + 1);
  console.log(`\n${verified.length}/${pending.length} passed verification. golden=${golden.length} held-out=${heldOut.length}`);
  console.log('By type:', Object.fromEntries(byType));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
