import { startBackend, stopBackend } from '../lib/backend-process';
import { runEval } from './run-eval';

async function main() {
  await startBackend();

  console.log('=== old (unchunked): opensearch ===');
  const old = await runEval(undefined, 'opensearch');
  console.log(JSON.stringify({ overall: old.overall, byQueryType: old.byQueryType }, null, 2));

  console.log('=== new (chunked): opensearch_chunks ===');
  const chunked = await runEval(undefined, 'opensearch_chunks');
  console.log(JSON.stringify({ overall: chunked.overall, byQueryType: chunked.byQueryType }, null, 2));

  await stopBackend();
}
main().catch(async (err) => {
  console.error(err);
  await stopBackend();
  process.exit(1);
});
