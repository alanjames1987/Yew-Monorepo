import {
  ConcurrencyLimitStrategy,
  JsonObject,
  TaskWorkflowDeclaration,
} from '@hatchet-dev/typescript-sdk/v1';

/**
 * The `ingest-integration-result` Hatchet task's definition, shared by both
 * sides (Epic Ur41rC5J, Phase 4) so they can't drift:
 *   - ResultIngestQueue (API) runs it: applies results to the database
 *   - ResultSubmitter (integration worker) enqueues it
 * Deliberately free of backend service imports - the integration worker
 * loads this file.
 */
export const RESULT_INGEST_TASK_NAME = 'ingest-integration-result';

// Hatchet's client gRPC limit is 4 MB; leave headroom for the envelope.
// Larger results go straight to the backend (POST /internal/worker/results).
export const MAX_QUEUED_RESULT_BYTES = 3 * 1024 * 1024;

// Hatchet carries the TaskResultMessage as plain JSON
export type ResultIngestTask = TaskWorkflowDeclaration<JsonObject, JsonObject>;

export const RESULT_INGEST_TASK_OPTIONS = {
  name: RESULT_INGEST_TASK_NAME,
  retries: 3,
  backoff: { factor: 2, maxSeconds: 60 },
  executionTimeout: '30m', // saves can embed through a remote provider
  scheduleTimeout: '168h',
  // One ingest at a time per integration, so a task's results apply in
  // order and sync state never races its own outputs.
  concurrency: {
    expression: 'input.userIntegrationId',
    maxRuns: 1,
    limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
  },
} as const;
