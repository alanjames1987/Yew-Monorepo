import { startBackend, stopBackend } from '../lib/backend-process';
import { runEval } from './run-eval';

/**
 * Reproduces the validated result from the chunk-based BM25 + OpenSearch
 * collapse + RRF fusion epic: `opensearch` alone (single-document
 * multi_match + identities should-clause) vs. `opensearch` fused with
 * `opensearch_chunks` (chunk-based collapse search) via the backend's own
 * mergeRankedLists - no new fusion code needed, both are just "text
 * engines" the existing multi-engine path already combines.
 *
 * Fusing beat either engine alone on every metric except a small
 * (~2pt hit@1, 0pt hit@3) dip on title-type queries - see the Trello
 * epic for the full history of what was tried to close that gap (title
 * chunks alone, several boost magnitudes on a dedicated title should
 * clause) before concluding fusion was the best tradeoff found.
 */
async function main() {
  await startBackend();

  console.log('=== baseline: opensearch ===');
  const baseline = await runEval(undefined, 'opensearch');
  console.log(JSON.stringify({ overall: baseline.overall, byQueryType: baseline.byQueryType }, null, 2));

  console.log('=== fused: opensearch + opensearch_chunks ===');
  const fused = await runEval(undefined, ['opensearch', 'opensearch_chunks']);
  console.log(JSON.stringify({ overall: fused.overall, byQueryType: fused.byQueryType }, null, 2));

  await stopBackend();
}
main().catch(async (err) => {
  console.error(err);
  await stopBackend();
  process.exit(1);
});
