import {
  ConcurrencyLimitStrategy,
  Priority,
} from '@hatchet-dev/typescript-sdk/v1';

import { ContextService } from '../../common/context/context.service';
import {
  RESOURCE_KEY_EXPRESSION,
  TaskRunnerService,
  TASK_RUNNER_TASK_NAME,
  perIntegrationMaxRunsExpression,
  resourceMaxRunsExpression,
  toHatchetPriority,
} from './task-runner.service';
import type { PollingJobData } from './polling-job';

// The runner passes job data through untouched, so these tests use
// placeholder data rather than a real job
const job = (fields: object = {}) => fields as PollingJobData;

// Unit tests for the Hatchet-backed task-runner (Epic Ur41rC5J, Phase 1).
// HatchetClient is mocked; no engine needed.

const task = {
  runNoWait: jest.fn().mockResolvedValue({}),
  delay: jest.fn().mockResolvedValue({}),
};
const worker = {
  start: jest.fn().mockReturnValue(new Promise(() => undefined)),
  stop: jest.fn().mockResolvedValue(undefined),
};
const runsList = jest.fn();
let taskOptions: any;
const hatchet = {
  task: jest.fn((opts: any) => {
    taskOptions = opts;
    return task;
  }),
  worker: jest.fn().mockResolvedValue(worker),
  runs: { list: runsList },
};

jest.mock('@hatchet-dev/typescript-sdk/v1', () => {
  const actual = jest.requireActual('@hatchet-dev/typescript-sdk/v1');
  return {
    ...actual,
    HatchetClient: { init: jest.fn(() => hatchet) },
  };
});

jest.mock('../../common/config/secrets', () => ({
  TASK_RUNNER_CONCURRENCY: 6,
  TASK_RUNNER_MAX_RUNS_PER_INTEGRATION: 4,
  CRAWLER_BROWSER_SESSIONS: 1,
  TASK_RUNNER_MAX_OCR_RUNS: 2,
}));

function buildService() {
  const logger = { logWithContext: jest.fn(), errorWithContext: jest.fn() };
  const contextService = { getLoggingContext: jest.fn().mockReturnValue({}) };
  return new TaskRunnerService(logger as any, contextService as any);
}

const ctx = (meta: Record<string, string>, retryCount = 0) => ({
  additionalMetadata: () => meta,
  workflowRunId: () => 'hatchet-run-1',
  retryCount: () => retryCount,
});

beforeEach(() => {
  jest.clearAllMocks();
  taskOptions = undefined;
});

// Phase 2 (Epic Ur41rC5J). Verified against a live Hatchet engine
// (2026-11-19): with 60 crawler tasks queued ahead of 20 Jellyfin tasks,
// Jellyfin started in 0.6s and finished in 9.7s while the crawler took 52s;
// peak 1 crawler, 2 OCR and 4 Jellyfin tasks at once.
describe('task-runner concurrency (fairness + shared resources)', () => {
  it('declares a per-integration round-robin key and a shared-resource key', async () => {
    const service = buildService();
    await service.add(job(), { jobId: 'x' });

    expect(taskOptions.concurrency).toEqual([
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
    ]);
  });

  it('caps crawler tasks at the browser sessions and OCR tasks at the OCR budget', () => {
    expect(RESOURCE_KEY_EXPRESSION).toContain("'crawler-browser'");
    expect(RESOURCE_KEY_EXPRESSION).toContain("'ocr'");
    expect(RESOURCE_KEY_EXPRESSION).toContain("'general'");
    // guarded so payloads without isImage (crawler, gmail, ...) don't error
    expect(RESOURCE_KEY_EXPRESSION).toContain(
      'has(input.task.payload.isImage)',
    );
    // Phase 5: limits come from the task input (input.limits), falling back
    // to this process's config only for tasks queued before they were
    // stamped. Proven against a live engine (2 workers): a cap of 2 in the
    // input held peak concurrency at exactly 2, a cap of 6 at 6.
    expect(resourceMaxRunsExpression()).toBe(
      "input.integrationDomain == 'crawler' ? (has(input.limits) && has(input.limits.crawlerBrowser) ? input.limits.crawlerBrowser : 1) : (has(input.task.payload) && has(input.task.payload.isImage) && input.task.payload.isImage == true ? (has(input.limits) && has(input.limits.ocr) ? input.limits.ocr : 2) : 1000)",
    );
    expect(perIntegrationMaxRunsExpression()).toBe(
      '(has(input.limits) && has(input.limits.perIntegration) ? input.limits.perIntegration : 4)',
    );
  });
});

describe('toHatchetPriority', () => {
  it('maps Canknowpy 1..10 onto Hatchet HIGH/MEDIUM/LOW', () => {
    expect(toHatchetPriority(1)).toBe(Priority.HIGH);
    expect(toHatchetPriority(2)).toBe(Priority.MEDIUM);
    expect(toHatchetPriority(3)).toBe(Priority.MEDIUM);
    expect(toHatchetPriority(4)).toBe(Priority.LOW);
    expect(toHatchetPriority(10)).toBe(Priority.LOW);
  });
});

describe('TaskRunnerService', () => {
  it('declares one task with retries and non-default timeouts', async () => {
    const service = buildService();
    await service.add(job({ a: 1 }), { jobId: 'j1' });

    expect(taskOptions).toMatchObject({
      name: TASK_RUNNER_TASK_NAME,
      retries: 2,
      backoff: { factor: 2, maxSeconds: 60 },
      executionTimeout: '1h',
      scheduleTimeout: '168h',
    });
  });

  it('add: runs now with the Canknowpy job id in metadata and emits waiting', async () => {
    const service = buildService();
    const waiting = jest.fn();
    service.on('waiting', waiting);

    const result = await service.add(job({ a: 1 }), {
      jobId: 'j1',
      priority: 1,
    });

    expect(task.runNoWait).toHaveBeenCalledWith(
      { a: 1, limits: { perIntegration: 4, crawlerBrowser: 1, ocr: 2 } },
      { priority: Priority.HIGH, additionalMetadata: { canknowpyJobId: 'j1' } },
    );
    expect(task.delay).not.toHaveBeenCalled();
    expect(result).toEqual({ id: 'j1' });
    expect(waiting).toHaveBeenCalledWith({
      id: 'j1',
      data: { a: 1, limits: { perIntegration: 4, crawlerBrowser: 1, ocr: 2 } },
      attemptsMade: 0,
    });
    // Must precede dispatch: a fast run can complete before runNoWait()
    // resolves, and a late 'waiting' would reopen the ledger row (found
    // against a live engine).
    expect(waiting.mock.invocationCallOrder[0]).toBeLessThan(
      task.runNoWait.mock.invocationCallOrder[0],
    );
  });

  it('add: a delay schedules the run (rounded up to whole seconds)', async () => {
    const service = buildService();

    await service.add(job({ a: 1 }), {
      jobId: 'j1',
      priority: 5,
      delayMs: 1500,
    });

    expect(task.delay).toHaveBeenCalledWith(
      2,
      { a: 1, limits: { perIntegration: 4, crawlerBrowser: 1, ocr: 2 } },
      { priority: Priority.LOW, additionalMetadata: { canknowpyJobId: 'j1' } },
    );
    expect(task.runNoWait).not.toHaveBeenCalled();
  });

  it('add: without a job id (retries) generates a unique one', async () => {
    const service = buildService();

    const a = await service.add(job({ a: 1 }));
    const b = await service.add(job({ a: 1 }));

    expect(a.id).toMatch(/^retry-/);
    expect(a.id).not.toBe(b.id);
  });

  it('run: hands the handler the Canknowpy job id, data and attempt count, then emits active and completed', async () => {
    const service = buildService();
    const handler = jest.fn().mockResolvedValue({ outputCount: 1 });
    service.process(handler);
    const events: string[] = [];
    service.on('active', () => events.push('active'));
    service.on('completed', (_job, result) =>
      events.push(`completed:${result.outputCount}`),
    );
    await service.add(job(), { jobId: 'x' }); // forces task declaration

    const output = await taskOptions.fn(
      { a: 1 },
      ctx({ canknowpyJobId: 'j1' }, 2),
    );

    expect(handler).toHaveBeenCalledWith({
      id: 'j1',
      data: { a: 1 },
      attemptsMade: 2,
    });
    expect(output).toEqual({ outputCount: 1 });
    expect(events).toEqual(['active', 'completed:1']);
  });

  it('run: a null handler result becomes an empty object', async () => {
    const service = buildService();
    service.process(jest.fn().mockResolvedValue(null));
    await service.add(job(), { jobId: 'x' });

    await expect(
      taskOptions.fn({}, ctx({ canknowpyJobId: 'j1' })),
    ).resolves.toEqual({});
  });

  it('run: a thrown error emits failed and is rethrown so Hatchet retries', async () => {
    const service = buildService();
    service.process(jest.fn().mockRejectedValue(new Error('boom')));
    const failed = jest.fn();
    service.on('failed', failed);
    await service.add(job(), { jobId: 'x' });

    await expect(
      taskOptions.fn({}, ctx({ canknowpyJobId: 'j1' })),
    ).rejects.toThrow('boom');
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'j1' }),
      expect.any(Error),
    );
  });

  it('run: the handler runs inside a logging context carrying the jobId', async () => {
    const service = buildService();
    let seen: any;
    service.process(async () => {
      seen = new ContextService().getLoggingContext();
      return {};
    });
    await service.add(job(), { jobId: 'x' });

    await taskOptions.fn({ userId: 'user-1' }, ctx({ canknowpyJobId: 'j1' }));

    expect(seen).toMatchObject({
      jobId: 'j1',
      requestId: 'hatchet-run-1',
      userId: 'user-1',
    });
  });

  it('run: falls back to the Hatchet run id when metadata has no Canknowpy job id', async () => {
    const service = buildService();
    const handler = jest.fn().mockResolvedValue({});
    service.process(handler);
    await service.add(job(), { jobId: 'x' });

    await taskOptions.fn({}, ctx({}));

    expect(handler.mock.calls[0][0].id).toBe('hatchet-run-1');
  });

  it('getLiveJobIds: pages through queued and running runs and returns their Canknowpy job ids', async () => {
    const service = buildService();
    const fullPage = Array.from({ length: 1000 }, (_, i) => ({
      additionalMetadata: { canknowpyJobId: `j${i}` },
    }));
    runsList.mockResolvedValueOnce({ rows: fullPage }).mockResolvedValueOnce({
      rows: [{ additionalMetadata: { canknowpyJobId: 'last' } }, {}],
    });

    const ids = await service.getLiveJobIds();

    expect(ids).toHaveLength(1001);
    expect(ids[1000]).toBe('last');
    expect(runsList).toHaveBeenCalledTimes(2);
    expect(runsList.mock.calls[0][0]).toMatchObject({
      statuses: ['QUEUED', 'RUNNING'],
      workflowNames: [TASK_RUNNER_TASK_NAME],
      onlyTasks: true,
      limit: 1000,
      offset: 0,
    });
    expect(runsList.mock.calls[1][0].offset).toBe(1000);
    // Looks back well past Hatchet's 1-hour default.
    const since: Date = runsList.mock.calls[0][0].since;
    expect(Date.now() - since.getTime()).toBeGreaterThan(24 * 60 * 60 * 1000);
  });

  it('onApplicationBootstrap starts a worker only when a handler is registered', async () => {
    const idle = buildService();
    await idle.onApplicationBootstrap();
    expect(hatchet.worker).not.toHaveBeenCalled();

    const service = buildService();
    service.process(jest.fn());
    await service.onApplicationBootstrap();

    expect(hatchet.worker).toHaveBeenCalledWith('canknowpy-task-runner', {
      workflows: [task],
      slots: 6,
      labels: {},
    });
    expect(worker.start).toHaveBeenCalled();

    await service.onModuleDestroy();
    expect(worker.stop).toHaveBeenCalled();
  });

  // Phase 5 (Epic Ur41rC5J): worker affinity + limits in the task input.
  it('add: requires a worker labelled for the task integration', async () => {
    const service = buildService();

    await service.add(job({ integrationDomain: 'jellyfin' }), {
      jobId: 'j1',
      priority: 5,
    });

    expect(task.runNoWait).toHaveBeenCalledWith(
      expect.objectContaining({ integrationDomain: 'jellyfin' }),
      expect.objectContaining({
        desiredWorkerLabels: {
          'run-jellyfin': { value: 'yes', required: true },
        },
      }),
    );
  });

  it('add: stamps this process limits, but a retry keeps its original limits', async () => {
    const service = buildService();
    const original = {
      limits: { perIntegration: 9, crawlerBrowser: 3, ocr: 5 },
    };

    await service.add(job(original), { jobId: 'j1' });

    expect(task.runNoWait.mock.calls[0][0]).toEqual(original);
  });

  it('onApplicationBootstrap advertises the labels the handler registered', async () => {
    const service = buildService();
    service.process(jest.fn(), {
      labels: () => ({ 'run-crawler': 'yes' }),
    });

    await service.onApplicationBootstrap();

    expect(hatchet.worker).toHaveBeenCalledWith(
      'canknowpy-task-runner',
      expect.objectContaining({ labels: { 'run-crawler': 'yes' } }),
    );
  });
});
