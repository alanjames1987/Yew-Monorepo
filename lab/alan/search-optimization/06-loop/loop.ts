import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { startBackend, stopBackend, waitForRestart } from '../lib/backend-process';
import { scoringKnobs } from '../04-knobs/registry';
import { Knob } from '../04-knobs/types';
import { runEval, EvalResult } from './run-eval';

const LOG_PATH = path.join(__dirname, '..', 'logs', `run-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);

// No LLM judge is in this loop's scoring path at all (run-eval.ts is
// deterministic exact-ID matching against the golden set, zero AI-API
// calls) - so this margin isn't about judge noise, it's about not
// treating a trivial handful-of-queries flip on a finite 575-query sample
// as a confirmed real-world improvement. 2 percentage points = ~11-12 of
// 575 queries flipping from miss to hit.
const MIN_IMPROVEMENT_MARGIN = 0.02;

// Hard ceiling on total knob attempts for this run, independent of
// per-pass diminishing returns - first real run of this automation, kept
// deliberately small to validate the mechanism before trusting it for
// longer. Not an API-cost constraint (there isn't one in this path) - see
// the conversation this was set up in.
const MAX_ITERATIONS = 20;

// TODO: tune once there's a real baseline - stop early (within the
// MAX_ITERATIONS budget) after this many consecutive non-kept attempts.
const DIMINISHING_RETURNS_LIMIT = 15;

let iterationCount = 0;

function log(entry: Record<string, unknown>) {
  fs.appendFileSync(LOG_PATH, JSON.stringify({ timestamp: new Date().toISOString(), ...entry }) + '\n');
  console.log(entry);
}

function isRegression(baseline: EvalResult, candidate: EvalResult): boolean {
  // Hard constraint from the ticket: a domain dropping below its OWN
  // current baseline is a regression, even if the overall average improved.
  return candidate.byDomain.some((d) => {
    const base = baseline.byDomain.find((b) => b.domain === d.domain);
    return base && d.hit1Rate < base.hit1Rate;
  });
}

function isRealImprovement(baseline: EvalResult, candidate: EvalResult): boolean {
  return candidate.overall.hit1Rate - baseline.overall.hit1Rate > MIN_IMPROVEMENT_MARGIN && !isRegression(baseline, candidate);
}

async function tryKnob(knob: Knob<any>, value: unknown, baseline: EvalResult): Promise<EvalResult | null> {
  iterationCount++;
  let revertToken: unknown;
  try {
    revertToken = await knob.apply(value);
    await waitForRestart();
    const candidate = await runEval();

    if (isRealImprovement(baseline, candidate)) {
      log({
        iteration: iterationCount, knob: knob.name, value, kept: true,
        baseline: baseline.overall, candidate: candidate.overall, byQueryType: candidate.byQueryType,
      });
      // Only commit on a kept, non-regressing improvement - see ticket step 6.
      execSync('git add backend/src/v1/search/search.service.ts', { cwd: path.join(__dirname, '..', '..', '..', '..') });
      execSync(
        `git commit -m "search: ${knob.name} -> ${JSON.stringify(value)} (hit@1 ${(baseline.overall.hit1Rate * 100).toFixed(1)}% -> ${(candidate.overall.hit1Rate * 100).toFixed(1)}%)"`,
        { cwd: path.join(__dirname, '..', '..', '..', '..') },
      );
      return candidate;
    }

    log({ iteration: iterationCount, knob: knob.name, value, kept: false, baseline: baseline.overall, candidate: candidate.overall });
    await knob.revert(revertToken);
    return null;
  } catch (err) {
    log({ iteration: iterationCount, knob: knob.name, value, error: String(err) });
    // revertToken is only meaningful if apply() itself succeeded - if
    // apply() is what threw, there's nothing to revert yet. Calling
    // revert(undefined) on a knob whose apply() never ran would be wrong,
    // not just redundant - skip it in that case.
    if (revertToken !== undefined) await knob.revert(revertToken);
    return null;
  }
}

async function runPass(knobs: Knob<any>[], baseline: EvalResult): Promise<EvalResult> {
  let current = baseline;
  let noImprovementStreak = 0;

  for (const knob of knobs) {
    for (const value of knob.candidates) {
      if (iterationCount >= MAX_ITERATIONS) {
        log({ phase: 'stopped', reason: 'MAX_ITERATIONS reached', iterationCount });
        return current;
      }
      if (noImprovementStreak >= DIMINISHING_RETURNS_LIMIT) return current;

      const result = await tryKnob(knob, value, current);
      if (result) {
        current = result;
        noImprovementStreak = 0;
      } else {
        noImprovementStreak++;
      }
    }
  }
  return current;
}

async function main() {
  await startBackend();
  let baseline = await runEval();
  log({ phase: 'baseline', scores: baseline.overall, byQueryType: baseline.byQueryType });

  // Indexing knobs (bm25LengthNorm, passageChunking) aren't runnable yet -
  // both throw "not yet implemented" since the reindex API they depend on
  // (Trello epic step 3) doesn't exist. Only the scoring pass runs for
  // this first real loop - no point spending iteration budget on
  // guaranteed failures. Re-add the indexing pass once that API exists.
  baseline = await runPass(scoringKnobs, baseline);

  await stopBackend();
  log({ phase: 'final', scores: baseline.overall, byQueryType: baseline.byQueryType, totalIterations: iterationCount });
  // TODO: step 7 - re-run against the held-out set and open a PR, per the ticket.
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error(err);
    await stopBackend();
    process.exit(1);
  });
}
