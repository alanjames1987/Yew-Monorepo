import * as fs from 'fs';
import * as path from 'path';
import { judgeOnce } from '../lib/judge';

const GOLDEN_SET_PATH = path.join(__dirname, '..', '02-golden-set', 'golden-set.jsonl');
const REPEATS = 5;
const SAMPLE_SIZE = 20;

/**
 * Grades the same fixed sample of (query, result) pairs REPEATS times
 * independently and reports how often the verdict flips - this is the
 * number the loop (06-loop/loop.ts's MIN_IMPROVEMENT_MARGIN) needs before
 * it can tell a real improvement from judge noise. Run this once before
 * trusting any loop output, per the ticket's "noisy-label problem"
 * discussion - there is no ground truth to check the judge against, so
 * this measures the judge's self-consistency instead.
 */
async function main() {
  const entries = fs
    .readFileSync(GOLDEN_SET_PATH, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .slice(0, SAMPLE_SIZE);

  let totalFlips = 0;
  for (const entry of entries) {
    // NOTE: this grades against the entry's own sourceTitle as a stand-in
    // candidate - once run-eval.ts is wired up for real, swap this to grade
    // the ACTUAL top search result for the query, which is what the loop
    // will really be judging.
    const verdicts = await Promise.all(
      Array.from({ length: REPEATS }, () => judgeOnce(entry.query, { title: entry.sourceTitle ?? '', snippet: '' })),
    );
    const yesCount = verdicts.filter((v) => v.satisfies).length;
    const flips = Math.min(yesCount, REPEATS - yesCount);
    totalFlips += flips;
    console.log(`"${entry.query}" - ${yesCount}/${REPEATS} yes`);
  }

  const flipRate = totalFlips / (entries.length * REPEATS);
  console.log(`\nVerdict-flip rate: ${(flipRate * 100).toFixed(1)}%`);
  console.log(`Suggested MIN_IMPROVEMENT_MARGIN for loop.ts: ${(flipRate * 2).toFixed(3)} (2x the flip rate)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
