import { Injectable } from '@nestjs/common';

import { PollingService } from './polling.service';
import { PollingProducer } from './polling.producer';
import { BaseTaskOutput } from '../_base/main';
import type { PollingJobData, PollingJobTask } from './polling-job';

/**
 * Everything a finished integration task causes in the backend, in one
 * place (Epic Ur41rC5J, Phase 3). Moved verbatim from PollingProcessor so a
 * worker can hand its result to the backend through a queue
 * (ResultIngestQueue) instead of writing to the database itself.
 *
 * The ORDER is the contract - do not reorder:
 *   1. save output (content upserts / soft-deletes, OpenSearch, embeddings)
 *   2. merge syncState - only after the output it covers is saved, so a
 *      crash in between re-fetches data rather than skipping it (Gmail
 *      historyId, Calendar sync token)
 *   3. enqueue follow-up tasks - after 1 and 2, so a child task can never
 *      start before its parent's content and sync state exist
 *   4. update lastSyncAt / nextSyncAt
 *
 * Safe to apply twice (queues deliver at least once): unchanged outputs are
 * no-ops in ContentReconciliationService (no re-index, re-embed or re-OCR),
 * syncState is a shallow merge of the same values, follow-ups go through the
 * task ledger's live dedup, and lastSyncAt is idempotent.
 */

export interface TaskResultMessage {
  // The task that produced this result - carried so the ingest's log lines
  // (and everything they cause) tie back to it (logging context jobId).
  jobId: string;
  taskType: string;
  // The finished task's job data - follow-up tasks inherit it.
  jobData: PollingJobData;
  userIntegrationId: string;
  integrationVersion: string;
  pollIntervalMinutes: number;
  // Sent as JSON when it crosses the queue, so timestamps may be strings
  // (see reviveOutput)
  output: TaskOutputJson[];
  syncState?: object | null;
  tasks: PollingJobTask[];
}

// A BaseTaskOutput, possibly after a round trip through JSON
export type TaskOutputJson = Omit<BaseTaskOutput, 'timestamp'> & {
  timestamp?: Date | string | null;
};

@Injectable()
export class TaskResultService {
  constructor(
    private readonly pollingService: PollingService,
    private readonly pollingProducer: PollingProducer,
  ) {}

  async applyResult(message: TaskResultMessage): Promise<void> {
    const {
      jobData,
      userIntegrationId,
      integrationVersion,
      pollIntervalMinutes,
      syncState,
    } = message;
    const output = (message.output || []).map(reviveOutput);
    const tasks = message.tasks || [];

    // 1. Save output to database
    if (output.length > 0) {
      await this.pollingService.saveOutput(
        userIntegrationId,
        integrationVersion,
        output,
      );
    }

    // 2. Save sync state (e.g. a sync token) only after the output it covers
    // is saved - a crash in between re-fetches data rather than skipping it
    if (syncState) {
      await this.pollingService.updateSyncState(userIntegrationId, syncState);
    }

    // 3. Enqueue follow-up tasks
    if (tasks.length > 0) {
      await this.pollingProducer.enqueueFollowUpTasks(jobData, tasks);
    }

    // 4. Update lastSyncAt (and nextSyncAt, for display) once this branch of
    // the task chain is done - either it produced output, or it's a
    // terminal task with no more follow-ups queued (genuinely caught up,
    // nothing new found). Only gating on output>0 left a fully-synced
    // integration with no new content permanently "due", since nothing
    // ever marked it synced.
    const isTerminalTask = tasks.length === 0;
    if (output.length > 0 || isTerminalTask) {
      await this.pollingService.updateLastSyncAt(
        userIntegrationId,
        pollIntervalMinutes,
      );
    }
  }
}

// A result that crossed the queue was JSON - turn the external timestamp
// back into a Date so saved rows are identical to an in-process save.
function reviveOutput(output: TaskOutputJson): BaseTaskOutput {
  const { timestamp } = output;
  if (typeof timestamp === 'string') {
    const date = new Date(timestamp);
    return {
      ...output,
      timestamp: Number.isNaN(date.getTime()) ? null : date,
    };
  }
  return { ...output, timestamp };
}
