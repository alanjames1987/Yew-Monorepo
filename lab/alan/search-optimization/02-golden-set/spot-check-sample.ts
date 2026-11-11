import * as fs from 'fs';
import * as path from 'path';

const GOLDEN_SET_PATH = path.join(__dirname, 'golden-set.jsonl');

/**
 * Prints N random golden-set entries for a human to eyeball once, before
 * trusting the generation+verification pipeline at thousands of pairs -
 * cheap insurance called out explicitly in the ticket's design discussion,
 * since there's no human team large enough to review every pair.
 */
function main(sampleSize = Number(process.argv[2]) || 25) {
  const entries = fs.readFileSync(GOLDEN_SET_PATH, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const sample = entries.slice().sort(() => Math.random() - 0.5).slice(0, sampleSize);

  for (const entry of sample) {
    console.log(`[${entry.domain}] "${entry.query}" -> expects ${entry.expectedResultIds.join(', ')}`);
  }
  console.log(`\n${sample.length} of ${entries.length} total entries - review for queries that are too generic, too copied-from-title, or don't make sense.`);
}

main();
