import * as fs from 'fs';
import * as path from 'path';
import { search } from '../lib/backend-client';

export interface GoldenSetEntry {
  id: string;
  query: string;
  domain: string;
  queryType: 'title' | 'body-detail' | 'sender-email' | 'sender-name';
  userIntegrationIds: string[];
  expectedResultIds: string[];
}

export interface DomainScore {
  domain: string;
  total: number;
  hit1: number;
  hit3: number;
  hit1Rate: number;
  hit3Rate: number;
}

export interface EvalResult {
  overall: DomainScore;
  byDomain: DomainScore[];
  // sender-email/sender-name entries expect a whole SET of documents (every
  // document for that identity), which is structurally easier to "hit"
  // than a single-document title/body-detail query - blending them into
  // one number hides a change that trades single-document precision for
  // identity recall (or vice versa). See Trello epic discussion.
  byQueryType: DomainScore[];
  perQuery: Array<{ id: string; query: string; domain: string; queryType: string; rank: number | null }>;
}

function loadGoldenSet(filePath: string): GoldenSetEntry[] {
  return fs
    .readFileSync(filePath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function scoreDomain(domain: string, rows: Array<{ rank: number | null }>): DomainScore {
  const total = rows.length;
  const hit1 = rows.filter((r) => r.rank === 0).length;
  const hit3 = rows.filter((r) => r.rank !== null && r.rank < 3).length;
  return {
    domain,
    total,
    hit1,
    hit3,
    hit1Rate: total ? hit1 / total : 0,
    hit3Rate: total ? hit3 / total : 0,
  };
}

/**
 * Deliberately NOT an LLM-judge call per query - exact ID-rank matching
 * against the golden set's pre-verified expectedResultIds. Fast and
 * deterministic, which matters when this runs hundreds of times inside the
 * loop. The LLM judge (lib/judge.ts) is for setup-time judgment calls where
 * there's no frozen ground truth yet - see 02-golden-set/ and
 * 03-judge-calibration/.
 */
export async function runEval(
  goldenSetPath = path.join(__dirname, '..', '02-golden-set', 'golden-set.jsonl'),
  // No longer selectable - see SearchOptions.engine in backend-client.ts.
  // Passing anything other than undefined now throws.
  engine?: string | string[],
): Promise<EvalResult> {
  const entries = loadGoldenSet(goldenSetPath);
  const perQuery: EvalResult['perQuery'] = [];

  for (const entry of entries) {
    const response = await search({
      query: entry.query,
      userIntegrationIds: entry.userIntegrationIds,
      limit: 10,
      engine,
    });
    const ids = response.results.map((r) => r.id);
    const rank = ids.findIndex((id) => entry.expectedResultIds.includes(id));
    perQuery.push({ id: entry.id, query: entry.query, domain: entry.domain, queryType: entry.queryType, rank: rank === -1 ? null : rank });
  }

  const domains = [...new Set(entries.map((e) => e.domain))];
  const byDomain = domains.map((domain) => scoreDomain(domain, perQuery.filter((r) => r.domain === domain)));

  const queryTypes = [...new Set(entries.map((e) => e.queryType))];
  const byQueryType = queryTypes.map((queryType) => scoreDomain(queryType, perQuery.filter((r) => r.queryType === queryType)));

  const overall = scoreDomain('overall', perQuery);

  return { overall, byDomain, byQueryType, perQuery };
}

if (require.main === module) {
  const engine = process.argv[2] || undefined;
  runEval(undefined, engine).then((result) => {
    console.log(JSON.stringify(result, null, 2));
  });
}
