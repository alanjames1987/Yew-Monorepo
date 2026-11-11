import * as fs from 'fs';
import * as path from 'path';
import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { getChatModel, extractText } from '../lib/langchain-client';

const TITLE_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'generate-query-from-title.md'), 'utf8');
const BODY_DETAIL_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'generate-query-from-document.md'), 'utf8');
const IDENTITY_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'generate-query-from-identity.md'), 'utf8');
const PENDING_PATH = path.join(__dirname, 'golden-set-pending.jsonl');

// Per-domain targets, sized against a ~1000-1150 doc corpus per domain -
// see Trello epic discussion: identity queries are capped by how many
// identities actually have enough associated documents to be a meaningful
// multi-document test (gmail has only ~32 identities with 5+ docs, ~153
// with 2+), not forced to an even split across all categories. Title/body
// -detail queries aren't identity-constrained, so they absorb the rest of
// the 1000 budget. IDENTITY_PER_DOMAIN identities each produce 2 queries
// (email-phrased + name-phrased), so 20 identities -> 40 queries.
const TITLE_PER_DOMAIN = 115;
const BODY_DETAIL_PER_DOMAIN = 115;
const IDENTITY_COUNT_PER_DOMAIN = 20;
const IDENTITY_DOMAINS = ['gmail', 'google-calendar'];
const MIN_DOCS_FOR_IDENTITY_QUERY = 2;

interface ContentRow {
  id: string;
  user_integration_id: string;
  integration_domain: string;
  content: { title?: string; body?: string; metadata?: Record<string, unknown> };
}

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

async function generateFromPrompt(template: string, replacements: Record<string, string>): Promise<string> {
  const model = await getChatModel('generation');
  let prompt = template;
  for (const [key, value] of Object.entries(replacements)) {
    prompt = prompt.replaceAll(`{{${key}}}`, value);
  }
  const response = await model.invoke(prompt);
  const text = extractText(response).trim();
  // Despite "output ONLY the query text," the model sometimes shows its
  // reasoning instead of just answering (seen the hard way: a multi-line
  // response weighing options before a final answer). A real query is one
  // short line - throwing here routes it through the existing per-item
  // try/catch at each call site instead of silently writing a paragraph
  // of deliberation into the dataset as if it were a query.
  if (text.includes('\n') || text.length > 200) {
    throw new Error(`Model output doesn't look like a single query line (${text.length} chars): ${text.slice(0, 80)}...`);
  }
  return text;
}

/** Extracts a display name for `email` from a raw "Name" <email>, ... header string. */
function extractNameFromHeader(header: string, email: string): string | null {
  const re = /"?([^",<]+?)"?\s*<\s*([^>]+)\s*>/g;
  let match;
  while ((match = re.exec(header))) {
    if (match[2].trim().toLowerCase() === email.toLowerCase()) {
      const name = match[1].trim();
      if (name && name.toLowerCase() !== email.toLowerCase()) return name;
    }
  }
  return null;
}

async function findDisplayName(pg: Awaited<ReturnType<typeof newPostgresClient>>, domain: string, email: string): Promise<string | null> {
  if (domain === 'gmail') {
    const { rows } = await pg.query(
      `SELECT content->'metadata'->>'from' as "from", content->'metadata'->>'to' as "to", content->'metadata'->>'cc' as "cc"
       FROM user_integration_content uic JOIN user_integration ui ON ui.id = uic.user_integration_id
       WHERE uic.user_id = $1 AND ui.integration_domain = $2
         AND content->'identities' @> $3::jsonb LIMIT 5`,
      [env.testUserId, domain, JSON.stringify([{ value: email }])],
    );
    for (const row of rows) {
      for (const header of [row.from, row.to, row.cc]) {
        if (!header) continue;
        const name = extractNameFromHeader(header, email);
        if (name) return name;
      }
    }
    return null;
  }

  if (domain === 'google-calendar') {
    const { rows } = await pg.query(
      `SELECT content->'metadata'->'organizer' as organizer, content->'metadata'->'attendees' as attendees
       FROM user_integration_content uic JOIN user_integration ui ON ui.id = uic.user_integration_id
       WHERE uic.user_id = $1 AND ui.integration_domain = $2
         AND content->'identities' @> $3::jsonb LIMIT 5`,
      [env.testUserId, domain, JSON.stringify([{ value: email }])],
    );
    for (const row of rows) {
      const organizer = row.organizer as { email?: string; displayName?: string } | null;
      if (organizer?.email?.toLowerCase() === email.toLowerCase() && organizer.displayName) return organizer.displayName;
      const attendees = (row.attendees as Array<{ email?: string; displayName?: string }>) ?? [];
      const match = attendees.find((a) => a.email?.toLowerCase() === email.toLowerCase());
      if (match?.displayName) return match.displayName;
    }
    return null;
  }

  return null;
}

async function generateTitleAndBodyDetailQueries(
  pg: Awaited<ReturnType<typeof newPostgresClient>>,
  out: fs.WriteStream,
  domain: string,
) {
  const { rows } = await pg.query<ContentRow>(
    `SELECT id, user_integration_id, integration_domain, content
     FROM user_integration_content WHERE user_id = $1 AND integration_domain = $2
     ORDER BY random() LIMIT $3`,
    [env.testUserId, domain, TITLE_PER_DOMAIN + BODY_DETAIL_PER_DOMAIN],
  );

  const titleRows = rows.slice(0, TITLE_PER_DOMAIN);
  const bodyDetailRows = rows.slice(TITLE_PER_DOMAIN, TITLE_PER_DOMAIN + BODY_DETAIL_PER_DOMAIN);

  for (const row of titleRows) {
    try {
      const query = await generateFromPrompt(TITLE_PROMPT, { title: row.content.title ?? '', domain });
      writeEntry(out, { query, domain, queryType: 'title', row });
      console.log(`[${domain}/title] "${query}"`);
    } catch (err) {
      console.error(`  [skip title ${row.id}] ${err instanceof Error ? err.message : err}`);
    }
  }

  for (const row of bodyDetailRows) {
    try {
      const query = await generateFromPrompt(BODY_DETAIL_PROMPT, { bodyExcerpt: (row.content.body ?? '').slice(0, 1000) });
      writeEntry(out, { query, domain, queryType: 'body-detail', row });
      console.log(`[${domain}/body-detail] "${query}"`);
    } catch (err) {
      console.error(`  [skip body-detail ${row.id}] ${err instanceof Error ? err.message : err}`);
    }
  }
}

function writeEntry(out: fs.WriteStream, params: { query: string; domain: string; queryType: QueryType; row: ContentRow }) {
  const { query, domain, queryType, row } = params;
  const entry: PendingEntry = {
    id: `${domain}-${queryType}-${row.id}`,
    query,
    domain,
    queryType,
    userIntegrationIds: [row.user_integration_id],
    expectedResultIds: [row.id],
    sourceTitle: row.content.title,
  };
  out.write(JSON.stringify(entry) + '\n');
}

async function generateIdentityQueries(pg: Awaited<ReturnType<typeof newPostgresClient>>, out: fs.WriteStream, domain: string) {
  // Richest identities first (most associated documents) - a one-off
  // address is functionally identical to a title/body-detail query and
  // doesn't test the "find ALL documents for this person" dynamic the
  // Scott Axel / m3medici bugs were actually about.
  // Excludes whichever identity sits on an implausibly large fraction of
  // this domain's documents - that's the account owner themselves
  // (recipient/organizer on nearly everything), not a real correspondent
  // worth a "find this person's content" query. Not hardcoded to Alan's
  // specific address - copy-from-user.ts is generic over source accounts,
  // so this exclusion needs to be too (confirmed necessary the hard way:
  // excluding only the TEST user's email missed Alan's real address,
  // which is still embedded in the copied content's identities).
  const { rows: totalRows } = await pg.query(
    `SELECT count(*) FROM user_integration_content uic JOIN user_integration ui ON ui.id = uic.user_integration_id
     WHERE uic.user_id = $1 AND ui.integration_domain = $2`,
    [env.testUserId, domain],
  );
  const ownerThreshold = Math.floor(Number(totalRows[0].count) * 0.5);

  const { rows: identityRows } = await pg.query(
    `SELECT identity->>'value' as email, count(DISTINCT uic.id) as doc_count
     FROM user_integration_content uic JOIN user_integration ui ON ui.id = uic.user_integration_id
     CROSS JOIN LATERAL jsonb_array_elements(uic.content->'identities') AS identity
     WHERE uic.user_id = $1 AND ui.integration_domain = $2
     GROUP BY identity->>'value'
     HAVING count(DISTINCT uic.id) >= $3 AND count(DISTINCT uic.id) < $4
     ORDER BY count(DISTINCT uic.id) DESC
     LIMIT $5`,
    [env.testUserId, domain, MIN_DOCS_FOR_IDENTITY_QUERY, ownerThreshold, IDENTITY_COUNT_PER_DOMAIN],
  );

  for (const { email, doc_count: docCount } of identityRows) {
    const { rows: docRows } = await pg.query(
      `SELECT uic.id, uic.content->>'title' as title
       FROM user_integration_content uic JOIN user_integration ui ON ui.id = uic.user_integration_id
       WHERE uic.user_id = $1 AND ui.integration_domain = $2
         AND uic.content->'identities' @> $3::jsonb`,
      [env.testUserId, domain, JSON.stringify([{ value: email }])],
    );
    if (!docRows.length) continue;

    // One consolidated test-user integration per domain (see
    // lib/test-integration.ts) - look it up directly rather than deriving
    // from docRows, which doesn't select that column.
    const expectedResultIds = docRows.map((r: any) => r.id);
    const sampleTitles = docRows.slice(0, 3).map((r: any) => `- ${r.title}`).join('\n');
    const displayName = (await findDisplayName(pg, domain, email)) ?? '(unknown - not in this account)';

    for (const mode of ['email', 'name'] as const) {
      if (mode === 'name' && displayName.startsWith('(unknown')) continue; // nothing to phrase a name query around
      let query: string;
      try {
        query = await generateFromPrompt(IDENTITY_PROMPT, {
          email,
          displayName,
          domain,
          docCount: String(docCount),
          sampleTitles,
          mode,
        });
      } catch (err) {
        console.error(`  [skip sender-${mode} ${email}] ${err instanceof Error ? err.message : err}`);
        continue;
      }
      const entry: PendingEntry = {
        id: `${domain}-sender-${mode}-${email}`,
        query,
        domain,
        queryType: mode === 'email' ? 'sender-email' : 'sender-name',
        userIntegrationIds: await resolveIntegrationIds(pg, domain),
        expectedResultIds,
        sourceTitle: `identity:${email}`,
      };
      out.write(JSON.stringify(entry) + '\n');
      console.log(`[${domain}/sender-${mode}] "${query}" (${expectedResultIds.length} expected docs)`);
    }
  }
}

async function resolveIntegrationIds(pg: Awaited<ReturnType<typeof newPostgresClient>>, domain: string): Promise<string[]> {
  const { rows } = await pg.query(
    `SELECT DISTINCT ui.id FROM user_integration ui WHERE ui.user_id = $1 AND ui.integration_domain = $2`,
    [env.testUserId, domain],
  );
  return rows.map((r: any) => r.id);
}

/**
 * Stratified golden-query generation - title, body-detail, and (for
 * domains with identities) sender-email/sender-name queries, sized per
 * the Trello epic discussion rather than one random document per entry.
 * Writes to golden-set-pending.jsonl - verify-golden-queries.ts is the
 * gate that promotes entries into the trusted, committed set.
 */
async function main() {
  env.requireTestUser();
  const pg = newPostgresClient();
  await pg.connect();

  const { rows: domainRows } = await pg.query(
    `SELECT DISTINCT ui.integration_domain FROM user_integration_content uic
     JOIN user_integration ui ON ui.id = uic.user_integration_id WHERE uic.user_id = $1`,
    [env.testUserId],
  );
  const domains = domainRows.map((r: any) => r.integration_domain);

  const out = fs.createWriteStream(PENDING_PATH, { flags: 'a' });
  for (const domain of domains) {
    console.log(`\n=== ${domain} ===`);
    await generateTitleAndBodyDetailQueries(pg, out, domain);
    if (IDENTITY_DOMAINS.includes(domain)) {
      await generateIdentityQueries(pg, out, domain);
    }
  }
  out.end();
  await pg.end();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
