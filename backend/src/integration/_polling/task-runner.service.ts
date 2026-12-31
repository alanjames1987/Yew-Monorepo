import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import {
  ConcurrencyLimitStrategy,
  Context,
  HatchetClient,
  JsonObject,
  Priority,
  TaskWorkflowDeclaration,
  Worker,
} from '@hatchet-dev/typescript-sdk/v1';
import { V1TaskStatus } from '@hatchet-dev/typescript-sdk/core';

import { CustomLoggerService } from '../../common/logger/logger.service';
import type { PollingJobData } from './polling-job';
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
 * Job identity: every run carries Canknowpy's own job id in Hatchet's
 * additionalMetadata (`canknowpyJobId`). For producer-deduped tasks that is the
 * content-derived id from PollingProducer.generateJobId, so the task ledger
 * (bull_job_id column) keeps the same ids as under Bull. Retries get a fresh
 * random id, as they got a fresh Bull id before.
 *
 * Config comes from the environment, read by the SDK itself:
 * HATCHET_CLIENT_TOKEN, HATCHET_CLIENT_HOST_PORT, HATCHET_CLIENT_TLS_STRATEGY,
 * HATCHET_CLIENT_API_URL.
 */

export const TASK_RUNNER_TASK_NAME = 'run-integration-task';

const CANKNOWPY_JOB_ID_KEY = 'canknowpyJobId';

// Hatchet's defaults would break Canknowpy: a 60s execution timeout (image-subtitle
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
//    starve another (Jellyfin). At most `limits.perIntegration` run at once
//    per integration.
// 2. Per shared resource: crawler tasks share the headless browser pool
//    (`limits.crawlerBrowser` = the pool's total sessions), image-subtitle
//    OCR shares CPU (`limits.ocr`), everything else is uncapped here.
//
// Phase 5: the limits travel IN THE TASK INPUT (`input.limits`, stamped by
// add() from the enqueuing process's config - normally the backend's), and
// the expressions read them from there. A task definition is registered by
// every worker, and the last registration wins - with several workers whose
// env differs, limits baked into the definition would flip-flop. Read from
// the input they have one source. The constants after `:` are only the
// fallback for tasks queued before limits were stamped.
// `has()` guards fields only some payloads carry.
const IS_OCR_TASK =
  'has(input.task.payload) && has(input.task.payload.isImage) && input.task.payload.isImage == true';
const IS_CRAWLER_TASK = "input.integrationDomain == 'crawler'";
export const RESOURCE_KEY_EXPRESSION = `${IS_CRAWLER_TASK} ? 'crawler-browser' : (${IS_OCR_TASK} ? 'ocr' : 'general')`;
const UNCAPPED = 1000;

export interface TaskLimits {
  perIntegration: number;
  crawlerBrowser: number;
  ocr: number;
}

/** This process's configured limits - stamped onto tasks it enqueues. */
export function taskLimits(): TaskLimits {
  return {
    perIntegration: TASK_RUNNER_MAX_RUNS_PER_INTEGRATION,
    crawlerBrowser: CRAWLER_BROWSER_SESSIONS,
    ocr: TASK_RUNNER_MAX_OCR_RUNS,
  };
}

function limitFromInput(key: keyof TaskLimits, fallback: number): string {
  return `(has(input.limits) && has(input.limits.${key}) ? input.limits.${key} : ${fallback})`;
}
export function perIntegrationMaxRunsExpression(): string {
  return limitFromInput('perIntegration', TASK_RUNNER_MAX_RUNS_PER_INTEGRATION);
}
export function resourceMaxRunsExpression(): string {
  return `${IS_CRAWLER_TASK} ? ${limitFromInput('crawlerBrowser', CRAWLER_BROWSER_SESSIONS)} : (${IS_OCR_TASK} ? ${limitFromInput('ocr', TASK_RUNNER_MAX_OCR_RUNS)} : ${UNCAPPED})`;
}
export function taskRunnerConcurrency() {
  return [
    {
      expression: 'input.userIntegrationId',
      maxRuns: perIntegrationMaxRunsExpression(),
      limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
    },
    {
      expression: RESOURCE_KEY_EXPRESSION,
      maxRuns: resourceMaxRunsExpression(),
      limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
    },
  ];
}

// Phase 5 worker affinity: a worker advertises `run-<domain>: yes` for every
// integration it may run (WORKER_INTEGRATIONS); every task requires its
// domain's label, so e.g. Jellyfin never lands on a remote crawler-only
// worker. Hatchet's delay()/schedule() does not carry desired labels, so a
// delayed retry is unrouted - PollingProcessor re-routes any task it isn't
// allowed to run (see handleTask).
export const WORKER_LABEL_VALUE = 'yes';
export function workerLabelFor(domain: string): string {
  return `run-${domain}`;
}

export function retryJob(
  jobData: PollingJobData,
  delayMs: number,
): [PollingJobData, TaskRunnerAddOptions] {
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
  data: PollingJobData;
  attemptsMade: number;
}

// What a handled task reports back: Hatchet stores it as the run's output,
// and the task ledger records the counts. A type, not an interface, so it
// fits Hatchet's JsonObject.
export type TaskRunSummary = {
  outputCount?: number;
  followUpTaskCount?: number;
  rerouted?: boolean;
  retryScheduled?: boolean;
  retryDelayMs?: number;
};

export type TaskRunnerHandler = (
  job: TaskRunnerJob,
) => Promise<TaskRunSummary | null>;

// Hatchet carries the job data as plain JSON
type TaskRunnerTask = TaskWorkflowDeclaration<JsonObject, JsonObject>;

export interface TaskRunnerAddOptions {
  // Canknowpy job id; omitted for retries, which get a random one.
  jobId?: string;
  // Canknowpy priority, 1 (highest) .. 10 (lowest), as used by PollingProducer.
  priority?: number;
  // Run after this many ms instead of immediately.
  delayMs?: number;
}

/**
 * Hatchet has three priority levels (higher runs first); Canknowpy's producer uses
 * 1..10 (lower runs first, one step per follow-up generation). Fresh `start`
 * tasks stay highest, the first couple of generations middle, deep backfill
 * lowest.
 */
export function toHatchetPriority(priority: number): Priority {
  if (priority <= 1) return Priority.HIGH;
  if (priority <= 3) return Priority.MEDIUM;
  return Priority.LOW;
}

@Injectable()
export class TaskRunnerService
  extends EventEmitter
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private client?: HatchetClient;
  private taskDeclaration?: TaskRunnerTask;
  private handler?: TaskRunnerHandler;
  private worker?: Worker;
  private labels?: () => Record<string, string>;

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

  private get task(): TaskRunnerTask {
    if (!this.taskDeclaration) {
      this.taskDeclaration = this.hatchet.task({
        name: TASK_RUNNER_TASK_NAME,
        retries: RETRIES,
        backoff: BACKOFF,
        executionTimeout: EXECUTION_TIMEOUT,
        scheduleTimeout: SCHEDULE_TIMEOUT,
        concurrency: taskRunnerConcurrency(),
        fn: (input: JsonObject, ctx: Context<JsonObject>) =>
          this.run(input, ctx),
      });
    }
    return this.taskDeclaration;
  }

  private async run(
    input: JsonObject,
    ctx: Context<JsonObject>,
  ): Promise<JsonObject> {
    if (!this.handler) {
      throw new Error('TaskRunnerService: no handler registered');
    }
    const metadata = ctx.additionalMetadata?.() ?? {};
    // Everything on this queue was put there by add(), as PollingJobData
    const data = input as unknown as PollingJobData;
    const job: TaskRunnerJob = {
      id: metadata[CANKNOWPY_JOB_ID_KEY] ?? ctx.workflowRunId(),
      data,
      attemptsMade: ctx.retryCount(),
    };

    const handler = this.handler;
    // Every log line this task causes carries its jobId (see ContextService).
    return ContextService.runBackgroundJob(
      { jobId: job.id, runId: ctx.workflowRunId?.(), userId: data?.userId },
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

  /**
   * Register the handler the worker runs for every task, and (Phase 5) the
   * labels it advertises - read when the worker starts, after integrations
   * have loaded.
   */
  process(
    handler: TaskRunnerHandler,
    opts: { labels?: () => Record<string, string> } = {},
  ): void {
    this.handler = handler;
    this.labels = opts.labels;
  }

  async add(
    data: PollingJobData,
    opts: TaskRunnerAddOptions = {},
  ): Promise<{ id: string }> {
    const id = opts.jobId ?? `retry-${randomUUID()}`;
    // Phase 5: stamp this process's limits (unless the task already carries
    // them - a retry keeps its original's) and require a worker labelled for
    // the task's integration.
    if (data && typeof data === 'object' && !data.limits) {
      data = { ...data, limits: taskLimits() };
    }
    const domain: string | undefined = data?.integrationDomain;
    const runOpts = {
      priority: toHatchetPriority(opts.priority ?? 10),
      additionalMetadata: { [CANKNOWPY_JOB_ID_KEY]: id },
      ...(domain
        ? {
            desiredWorkerLabels: {
              [workerLabelFor(domain)]: {
                value: WORKER_LABEL_VALUE,
                required: true,
              },
            },
          }
        : {}),
    };

    // Emit 'waiting' BEFORE dispatching: Hatchet can start (and finish) the
    // run before runNoWait() resolves, and a 'waiting' emitted afterwards
    // would land after 'completed' and reopen the ledger row as queued.
    this.emit('waiting', { id, data, attemptsMade: 0 });

    // Sent as JSON: run() reads it back as PollingJobData
    const input = data as unknown as JsonObject;
    if (opts.delayMs && opts.delayMs > 0) {
      await this.task.delay(Math.ceil(opts.delayMs / 1000), input, runOpts);
    } else {
      await this.task.runNoWait(input, runOpts);
    }

    return { id };
  }

  /** Canknowpy job ids of every queued or running task (for the ledger reconcile). */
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
          CANKNOWPY_JOB_ID_KEY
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
      const labels = this.labels?.() ?? {};
      this.worker = await this.hatchet.worker('canknowpy-task-runner', {
        workflows: [this.task],
        slots: TASK_RUNNER_CONCURRENCY,
        labels,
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
        `Task runner worker started (Hatchet, ${TASK_RUNNER_CONCURRENCY} slots, runs: ${
          Object.keys(labels)
            .map((label) => label.replace(/^run-/, ''))
            .join(', ') || 'nothing'
        })`,
        { ...context, workerLabels: labels },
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
