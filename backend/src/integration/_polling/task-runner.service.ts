import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import {
  ConcurrencyLimitStrategy,
  HatchetClient,
  Priority,
} from '@hatchet-dev/typescript-sdk/v1';
import { V1TaskStatus } from '@hatchet-dev/typescript-sdk/core';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import {
  CRAWLER_BROWSER_SESSIONS,
  TASK_RUNNER_CONCURRENCY,
  TASK_RUNNER_MAX_OCR_RUNS,
  TASK_RUNNER_MAX_RUNS_PER_INTEGRATION,
} from '../../common/config/secrets';

/**
 * The task-runner queue, backed by Hatchet (Epic Ur41rC5J, Phase 1).
 * Replaces the Bull `task-runner` queue with the same job name and the same
 * lifecycle events, so PollingProducer / PollingProcessor / TaskMirrorService
 * keep their shape:
 *
 *   add()      -> enqueue now, or after a delay (retries)
 *   process()  -> register the single handler the worker runs
 *   events     -> 'waiting' (job), 'active' (job), 'completed' (job, result),
 *                 'failed' (job, error) - emitted from this process
 *
 * Job identity: every run carries Yew's own job id in Hatchet's
 * additionalMetadata (`yewJobId`). For producer-deduped tasks that is the
 * content-derived id from PollingProducer.generateJobId, so the task ledger
 * (bull_job_id column) keeps the same ids as under Bull. Retries get a fresh
 * random id, as they got a fresh Bull id before.
 *
 * Config comes from the environment, read by the SDK itself:
 * HATCHET_CLIENT_TOKEN, HATCHET_CLIENT_HOST_PORT, HATCHET_CLIENT_TLS_STRATEGY,
 * HATCHET_CLIENT_API_URL.
 */

export const TASK_RUNNER_TASK_NAME = 'run-integration-task';

const YEW_JOB_ID_KEY = 'yewJobId';

// Hatchet's defaults would break Yew: a 60s execution timeout (image-subtitle
// OCR runs for minutes) and a 5m schedule timeout (a backfill of thousands of
// tasks waits far longer than that in the queue, so most would be cancelled).
const EXECUTION_TIMEOUT = '1h';
const SCHEDULE_TIMEOUT = '168h';

// Same as Bull's `attempts: 3` + exponential 2s backoff (2s, 4s).
const RETRIES = 2;
const BACKOFF = { factor: 2, maxSeconds: 60 };

// How far back to look for live runs (Hatchet's list defaults to 1 hour).
const LIVE_RUN_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;
const LIST_PAGE_SIZE = 1000;

// Phase 2 (Epic Ur41rC5J): fairness and shared-resource limits, enforced by
// the Hatchet engine across every worker. A task runs only when BOTH keys
// have room:
//
// 1. Per user-integration, round robin: each user-integration is its own
//    group. When a slot frees up the engine takes the next task from the next
//    group in rotation, so a huge backlog in one integration (a crawler) can't
//    starve another (Jellyfin). At most TASK_RUNNER_MAX_RUNS_PER_INTEGRATION
//    run at once per integration.
// 2. Per shared resource: crawler tasks share the headless browser
//    (CRAWLER_BROWSER_SESSIONS, = headless-crawler's CONCURRENT), image-
//    subtitle OCR shares the CPU (TASK_RUNNER_MAX_OCR_RUNS), everything else
//    is uncapped here. `has()` guards fields only some payloads carry.
const IS_OCR_TASK =
  'has(input.task.payload) && has(input.task.payload.isImage) && input.task.payload.isImage == true';
const IS_CRAWLER_TASK = "input.integrationDomain == 'crawler'";
export const RESOURCE_KEY_EXPRESSION = `${IS_CRAWLER_TASK} ? 'crawler-browser' : (${IS_OCR_TASK} ? 'ocr' : 'general')`;
const UNCAPPED = 1000;
export function resourceMaxRunsExpression(): string {
  return `${IS_CRAWLER_TASK} ? ${CRAWLER_BROWSER_SESSIONS} : (${IS_OCR_TASK} ? ${TASK_RUNNER_MAX_OCR_RUNS} : ${UNCAPPED})`;
}
export function taskRunnerConcurrency() {
  return [
    {
      expression: 'input.userIntegrationId',
      maxRuns: TASK_RUNNER_MAX_RUNS_PER_INTEGRATION,
      limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
    },
    {
      expression: RESOURCE_KEY_EXPRESSION,
      maxRuns: resourceMaxRunsExpression(),
      limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
    },
  ];
}

/**
 * The retry of a task that hit a retryable error (429/503/504/network): the
 * same job data with retryCount+1, at the task's current priority, after a
 * delay. Shared by PollingProducer.enqueueRetryTask (backend) and the
 * processor (worker), so the two can't drift.
 */
export function retryJob(
  jobData: Record<string, any>,
  delayMs: number,
): [Record<string, any>, TaskRunnerAddOptions] {
  return [
    { ...jobData, retryCount: Number(jobData.retryCount || 0) + 1 },
    {
      priority: Number(jobData.currentPriority || 5),
      delayMs: Math.max(0, delayMs),
    },
  ];
}

export interface TaskRunnerJob {
  id: string;
  data: any;
  attemptsMade: number;
}

export type TaskRunnerHandler = (job: TaskRunnerJob) => Promise<any>;

export interface TaskRunnerAddOptions {
  // Yew job id; omitted for retries, which get a random one.
  jobId?: string;
  // Yew priority, 1 (highest) .. 10 (lowest), as used by PollingProducer.
  priority?: number;
  // Run after this many ms instead of immediately.
  delayMs?: number;
}

/**
 * Hatchet has three priority levels (higher runs first); Yew's producer uses
 * 1..10 (lower runs first, one step per follow-up generation). Fresh `start`
 * tasks stay highest, the first couple of generations middle, deep backfill
 * lowest.
 */
export function toHatchetPriority(yewPriority: number): Priority {
  if (yewPriority <= 1) return Priority.HIGH;
  if (yewPriority <= 3) return Priority.MEDIUM;
  return Priority.LOW;
}

@Injectable()
export class TaskRunnerService
  extends EventEmitter
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private client?: HatchetClient;
  private taskDeclaration?: any;
  private handler?: TaskRunnerHandler;
  private worker?: any;

  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {
    super();
  }

  // Created lazily so merely importing the module (e.g. in unit tests or a
  // process that never touches the queue) doesn't require Hatchet config.
  private get hatchet(): HatchetClient {
    if (!this.client) {
      this.client = HatchetClient.init();
    }
    return this.client;
  }

  private get task(): any {
    if (!this.taskDeclaration) {
      this.taskDeclaration = this.hatchet.task({
        name: TASK_RUNNER_TASK_NAME,
        retries: RETRIES,
        backoff: BACKOFF,
        executionTimeout: EXECUTION_TIMEOUT,
        scheduleTimeout: SCHEDULE_TIMEOUT,
        concurrency: taskRunnerConcurrency(),
        fn: (input: any, ctx: any) => this.run(input, ctx),
      });
    }
    return this.taskDeclaration;
  }

  private async run(input: any, ctx: any): Promise<Record<string, any>> {
    if (!this.handler) {
      throw new Error('TaskRunnerService: no handler registered');
    }
    const metadata = ctx.additionalMetadata?.() ?? {};
    const job: TaskRunnerJob = {
      id: metadata[YEW_JOB_ID_KEY] ?? ctx.workflowRunId(),
      data: input,
      attemptsMade: ctx.retryCount(),
    };

    const handler = this.handler;
    // Every log line this task causes carries its jobId (see ContextService).
    return ContextService.runBackgroundJob(
      { jobId: job.id, runId: ctx.workflowRunId?.(), userId: input?.userId },
      async () => {
        this.emit('active', job);
        try {
          const result = await handler(job);
          this.emit('completed', job, result);
          // Hatchet task output must be an object.
          return result ?? {};
        } catch (error) {
          this.emit('failed', job, error);
          throw error;
        }
      },
    );
  }

  /** Register the handler the worker runs for every task. */
  process(handler: TaskRunnerHandler): void {
    this.handler = handler;
  }

  async add(
    data: any,
    opts: TaskRunnerAddOptions = {},
  ): Promise<{ id: string }> {
    const id = opts.jobId ?? `retry-${randomUUID()}`;
    const runOpts = {
      priority: toHatchetPriority(opts.priority ?? 10),
      additionalMetadata: { [YEW_JOB_ID_KEY]: id },
    };

    // Emit 'waiting' BEFORE dispatching: Hatchet can start (and finish) the
    // run before runNoWait() resolves, and a 'waiting' emitted afterwards
    // would land after 'completed' and reopen the ledger row as queued.
    this.emit('waiting', { id, data, attemptsMade: 0 });

    if (opts.delayMs && opts.delayMs > 0) {
      await this.task.delay(Math.ceil(opts.delayMs / 1000), data, runOpts);
    } else {
      await this.task.runNoWait(data, runOpts);
    }

    return { id };
  }

  /** Yew job ids of every queued or running task (for the ledger reconcile). */
  async getLiveJobIds(): Promise<string[]> {
    const ids: string[] = [];
    const since = new Date(Date.now() - LIVE_RUN_LOOKBACK_MS);
    for (let offset = 0; ; offset += LIST_PAGE_SIZE) {
      const page = await this.hatchet.runs.list({
        since,
        statuses: [V1TaskStatus.QUEUED, V1TaskStatus.RUNNING],
        workflowNames: [TASK_RUNNER_TASK_NAME],
        onlyTasks: true,
        limit: LIST_PAGE_SIZE,
        offset,
      });
      for (const row of page.rows ?? []) {
        const id = (row.additionalMetadata as Record<string, string>)?.[
          YEW_JOB_ID_KEY
        ];
        if (id) ids.push(id);
      }
      if ((page.rows?.length ?? 0) < LIST_PAGE_SIZE) break;
    }
    return ids;
  }

  /** Queued/running counts, for the scheduler's log line. */
  async getJobCounts(): Promise<{ waiting: number; active: number }> {
    const count = async (status: V1TaskStatus) => {
      const page = await this.hatchet.runs.list({
        since: new Date(Date.now() - LIVE_RUN_LOOKBACK_MS),
        statuses: [status],
        workflowNames: [TASK_RUNNER_TASK_NAME],
        onlyTasks: true,
        limit: 1,
      });
      return page.pagination?.num_pages ?? page.rows?.length ?? 0;
    };
    const [waiting, active] = await Promise.all([
      count(V1TaskStatus.QUEUED),
      count(V1TaskStatus.RUNNING),
    ]);
    return { waiting, active };
  }

  /**
   * Starts the worker once every module has registered (PollingProcessor
   * registers its handler in onModuleInit). Only processes that registered a
   * handler run a worker.
   */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.handler) return;
    const context = {
      module: 'TaskRunnerService',
      method: 'onApplicationBootstrap',
      ...this.contextService.getLoggingContext(),
    };
    try {
      this.worker = await this.hatchet.worker('yew-task-runner', {
        workflows: [this.task],
        slots: TASK_RUNNER_CONCURRENCY,
      });
      // start() resolves only when the worker stops, so don't await it.
      this.worker.start().catch((error: Error) => {
        this.logger.errorWithContext(
          `Task runner worker stopped with an error: ${error.message}`,
          error.stack || '',
          context,
        );
      });
      this.logger.logWithContext(
        `Task runner worker started (Hatchet, ${TASK_RUNNER_CONCURRENCY} slots)`,
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        `Task runner worker failed to start: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.stop();
    }
  }
}
