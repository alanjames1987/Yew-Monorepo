import { INestApplication } from '@nestjs/common';
import { json } from 'express';

// The internal worker API's results route takes whole task results - the
// ones too large for the ingest queue (>3 MB) - so it gets its own JSON
// parser with a larger limit. Must be registered before Nest's default
// parser (added at app init), which then skips the already-read body. Every
// other route keeps the 100kb default. Epic Ur41rC5J, Phase 4.
export const INTERNAL_WORKER_RESULTS_BODY_LIMIT = '64mb';

export function applyInternalWorkerBodyLimits(app: INestApplication): void {
  const parser = json({ limit: INTERNAL_WORKER_RESULTS_BODY_LIMIT });
  // Wrapped in a named function on purpose: Nest decides whether to add its
  // own global JSON parser by looking for a middleware NAMED `jsonParser`
  // (express.json()'s name) in the stack. Registering express.json()
  // directly - even on one path - makes Nest skip its default, leaving
  // every other route with no JSON body parsing at all.
  app.use(
    '/v1/internal/worker/results',
    function internalWorkerResultsBodyParser(req: any, res: any, next: any) {
      parser(req, res, next);
    },
  );
}
