import type { IntegrationCredentials } from '../_base/main';
import type { TaskLimits } from './task-runner.service';

/**
 * One polling task as it travels through the queue: built by
 * PollingProducer, read by PollingProcessor, copied (with a new `task`) for
 * each follow-up and retry. It goes through Hatchet as JSON, so dates
 * arrive as strings.
 */
export interface PollingJobData {
  userIntegrationId: string;
  userId: string;
  integrationDomain: string;
  credentials: IntegrationCredentials;
  config: Record<string, unknown>;
  syncState: Record<string, unknown>;
  pollIntervalMinutes: number;
  task: PollingJobTask;
  // Canknowpy priority, 1 (highest) .. 10, one step lower per follow-up generation
  currentPriority: number;
  retryCount: number;
  // A user-triggered re-sync: every task in the chain re-pulls from source
  forceRefetch?: boolean;
  // Stamped by TaskRunnerService.add; a retry keeps its original's
  limits?: TaskLimits;
}

/**
 * A job as TaskRunnerService's lifecycle events carry it. In the worker that
 * ran it, it's the full PollingJobData; re-emitted in the backend from a
 * remote worker's event, it has been through redactJobData and may lack
 * fields. Listeners check what they read.
 */
export interface TaskEventJob {
  id: string;
  data: Partial<PollingJobData>;
  attemptsMade: number;
}

/** Job data with credentials, config and sync state taken out. */
export type RedactedPollingJobData = Omit<
  Partial<PollingJobData>,
  'credentials' | 'config' | 'syncState'
>;

/** A BaseTask as it crosses the queue: a plain object, not a class. */
export interface PollingJobTask {
  type: string;
  payload: object;
}
