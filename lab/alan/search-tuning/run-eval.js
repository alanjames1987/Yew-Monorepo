#!/usr/bin/env node
// Fixed eval harness for the Elasticsearch hybrid/vector search-tuning
// loop. Scoring is deliberately simple: for each query, is the one
// human-picked "correct" page in the top 1 result (hit@1) and in the
// top 3 (hit@3)? No composite/weighted score - just two plain
// percentages anyone can sanity-check against eval-queries.json's own
// rationale field.
//
// Usage:
//   node run-eval.js --mode=hybrid [--limit=10] [--label="some note"]
// Modes:
//   postgres      - default engine, no params (baseline reference only)
//   elasticsearch - ES multi_match text search only
//   vector        - vector search only (current embedding config)
//   hybrid        - ES text + vector, merged via RRF (the actual target)

const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://api.yewsearch.com';
const SESSION_FILE = path.join(__dirname, '..', 'client-cli', 'session.json');
const QUERIES_FILE = path.join(__dirname, 'eval-queries.json');
const CONFIG_FILE = path.join(__dirname, 'current-config.json');
const HISTORY_FILE = path.join(__dirname, 'eval-history.jsonl');

function parseArgs() {
  const args = { mode: 'hybrid', limit: '10', label: '' };
  for (const arg of process.argv.slice(2)) {
    const [key, value] = arg.replace(/^--/, '').split('=');
    args[key] = value ?? true;
  }
  return args;
}

function loadCookie() {
  const sessions = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
  const session = sessions[BASE_URL];
  if (!session) {
    throw new Error(`No saved session for ${BASE_URL} in ${SESSION_FILE}`);
  }
  return session.cookie;
}

// The saved-search body for one eval query (Trello qpjOXRxe). Same mode
// rules as before; only the transport changed (POST then GET by id).
function buildSearchBody(mode, query, embeddingConfigId, userIntegrationIds) {
  const body = { q: query };

  // Every mode scopes to the known crawler/wikipedia user-integrations -
  // without this, a plain-text query runs against the whole account
  // (gmail included), and Gmail's inbox volume alone drowns out the
  // handful of crawled/wikipedia pages these queries are about. Found by
  // running postgres/elasticsearch mode post-rename-fix and getting 0%
  // hit@1 across the board, with every top-3 result a mail.google.com link.
  if (userIntegrationIds?.length) {
    body.inUserIntegrationIds = userIntegrationIds;
  }

  if (mode === 'postgres') {
    // No longer possible - Trello card QYTBsIfA removed the legacy
    // Postgres search engine and inEngines/ninEngines entirely. Search
    // now always fuses both OpenSearch text engines unconditionally, so
    // there's no way to isolate Postgres-only behavior anymore.
    throw new Error("'postgres' mode no longer exists - QYTBsIfA removed the legacy Postgres search engine");
  } else if (mode === 'elasticsearch') {
    // Kept as the CLI's mode name since every eval-history.jsonl record
    // uses it. No-op now (inEngines is gone - see QYTBsIfA) - the real
    // search always fuses both OpenSearch text engines together, which is
    // a broader result set than this mode historically produced
    // (opensearch alone).
  } else if (mode === 'vector') {
    // No longer possible - ninEngines (the only way to exclude the text
    // engines for a pure-vector search) was removed by QYTBsIfA.
    throw new Error("'vector' mode no longer exists - QYTBsIfA removed ninEngines, so text engines can no longer be excluded");
  } else if (mode === 'hybrid') {
    if (!embeddingConfigId) {
      throw new Error('hybrid mode requires an embeddingConfigId in current-config.json');
    }
    // Singular: the backend takes one embeddingConfigId. This used to send
    // `embeddingConfigIds`, which the backend silently stripped, so hybrid
    // runs were really text-only.
    body.embeddingConfigId = embeddingConfigId;
  } else {
    throw new Error(`Unknown mode: ${mode}`);
  }

  return body;
}

async function runQuery(cookie, mode, query, limit, embeddingConfigId, userIntegrationIds) {
  const body = buildSearchBody(mode, query, embeddingConfigId, userIntegrationIds);
  // ES cold connections have been observed taking up to ~60-90s from this
  // network path - generous timeouts to avoid false negatives.
  const created = await fetch(`${BASE_URL}/v1/search-query`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  const createdBody = await created.json();
  if (!created.ok) {
    throw new Error(`${created.status}: ${JSON.stringify(createdBody)}`);
  }

  const params = new URLSearchParams({
    searchQueryId: createdBody.result.id,
    limit: String(limit),
  });
  const res = await fetch(`${BASE_URL}/v1/search/results?${params.toString()}`, {
    headers: { Cookie: cookie },
    signal: AbortSignal.timeout(120000),
  });
  const resultsBody = await res.json();
  if (!res.ok) {
    throw new Error(`${res.status}: ${JSON.stringify(resultsBody)}`);
  }
  return (resultsBody.results || []).map((r) => r.content && r.content.source);
}

async function main() {
  const args = parseArgs();
  const mode = args.mode;
  const limit = Number(args.limit) || 10;

  const cookie = loadCookie();
  const queries = JSON.parse(fs.readFileSync(QUERIES_FILE, 'utf8'));
  const configFile = args.config
    ? path.resolve(__dirname, args.config)
    : CONFIG_FILE;
  const config = fs.existsSync(configFile)
    ? JSON.parse(fs.readFileSync(configFile, 'utf8'))
    : {};

  console.log(`Mode: ${mode}  Limit: ${limit}  Config: ${JSON.stringify(config)}`);
  console.log('');

  const perQuery = [];
  let hit1Count = 0;
  let hit3Count = 0;

  for (const { query, expectedSource, rationale } of queries) {
    let sources = [];
    let error = null;
    // Retry once - occasional transient 500s/timeouts observed against the
    // homelab-hosted ES over the internet on the first request after an
    // idle period. A single blip shouldn't skew the score.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        sources = await runQuery(cookie, mode, query, limit, config.embeddingConfigId, config.userIntegrationIds);
        error = null;
        break;
      } catch (e) {
        error = e.message;
      }
    }

    const rank = sources.indexOf(expectedSource);
    const hit1 = rank === 0;
    const hit3 = rank >= 0 && rank < 3;
    if (hit1) hit1Count++;
    if (hit3) hit3Count++;

    perQuery.push({
      query,
      expectedSource,
      rank: rank === -1 ? null : rank + 1,
      hit1,
      hit3,
      actualTop3: sources.slice(0, 3),
      error,
    });

    const status = error ? `ERROR: ${error}` : hit1 ? 'HIT@1' : hit3 ? `hit@${rank + 1}` : 'MISS';
    console.log(`[${status.padEnd(9)}] ${query}`);
    if (!hit1 && !error) {
      console.log(`            expected: ${expectedSource}`);
      console.log(`            got top3: ${sources.slice(0, 3).join(' | ')}`);
      console.log(`            why expected: ${rationale}`);
    }
  }

  const total = queries.length;
  const hit1Rate = ((hit1Count / total) * 100).toFixed(1);
  const hit3Rate = ((hit3Count / total) * 100).toFixed(1);

  console.log('');
  console.log(`hit@1: ${hit1Count}/${total} (${hit1Rate}%)`);
  console.log(`hit@3: ${hit3Count}/${total} (${hit3Rate}%)`);

  const record = {
    timestamp: new Date().toISOString(),
    mode,
    label: args.label || null,
    config,
    hit1Count,
    hit3Count,
    total,
    hit1Rate: Number(hit1Rate),
    hit3Rate: Number(hit3Rate),
    perQuery,
  };
  fs.appendFileSync(HISTORY_FILE, JSON.stringify(record) + '\n');
  console.log(`\nAppended to ${HISTORY_FILE}`);
}

main().catch((e) => {
  console.error('FATAL:', e.message);
  process.exit(1);
});
