import type { TaskRunSummary } from './task-runner.service';
import type { PollingJobData, RedactedPollingJobData } from './polling-job';

/**
 * Task lifecycle events, as TaskRunnerService emits them and TaskMirrorService
 * records them in the task ledger (Epic Ur41rC5J, Phase 4). In the API
 * process they arrive in-process (the producer's 'waiting'); from an
 * integration worker they're forwarded over the internal worker API
 * (TaskEventForwarder -> POST /v1/internal/worker/task-event) and re-emitted
 * on the API's TaskRunnerService, so TaskMirrorService sees one stream.
 */
export const TASK_EVENTS = [
  'waiting',
  'active',
  'completed',
  'failed',
] as const;
export type TaskEvent = (typeof TASK_EVENTS)[number];

// Keys in a task-runner job's data that hold secrets or runtime-injected
// blobs - never persisted to the ledger, and never sent with an event.
export const REDACTED_JOB_KEYS = [
  'credentials',
  'config',
  'syncState',
] as const;

export function redactJobData(
  data: Partial<PollingJobData> | undefined,
): RedactedPollingJobData {
  const payload: Partial<PollingJobData> = { ...(data || {}) };
  for (const key of REDACTED_JOB_KEYS) {
    delete payload[key];
  }
  return payload;
}

export interface TaskEventMessage {
  event: TaskEvent;
  job: { id: string; data: RedactedPollingJobData; attemptsMade: number };
  // 'completed' only: the handler's small summary ({ outputCount, ... }).
  result?: TaskRunSummary;
  // 'failed' only.
  error?: string;
}
