import { Priority } from '@hatchet-dev/typescript-sdk/v1';

import {
  TaskRunnerService,
  TASK_RUNNER_TASK_NAME,
  toHatchetPriority,
} from './task-runner.service';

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

describe('toHatchetPriority', () => {
  it('maps Yew 1..10 onto Hatchet HIGH/MEDIUM/LOW', () => {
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
    await service.add({ a: 1 }, { jobId: 'j1' });

    expect(taskOptions).toMatchObject({
      name: TASK_RUNNER_TASK_NAME,
      retries: 2,
      backoff: { factor: 2, maxSeconds: 60 },
      executionTimeout: '1h',
      scheduleTimeout: '168h',
    });
  });

  it('add: runs now with the Yew job id in metadata and emits waiting', async () => {
    const service = buildService();
    const waiting = jest.fn();
    service.on('waiting', waiting);

    const result = await service.add({ a: 1 }, { jobId: 'j1', priority: 1 });

    expect(task.runNoWait).toHaveBeenCalledWith(
      { a: 1 },
      { priority: Priority.HIGH, additionalMetadata: { yewJobId: 'j1' } },
    );
    expect(task.delay).not.toHaveBeenCalled();
    expect(result).toEqual({ id: 'j1' });
    expect(waiting).toHaveBeenCalledWith({
      id: 'j1',
      data: { a: 1 },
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

    await service.add({ a: 1 }, { jobId: 'j1', priority: 5, delayMs: 1500 });

    expect(task.delay).toHaveBeenCalledWith(
      2,
      { a: 1 },
      { priority: Priority.LOW, additionalMetadata: { yewJobId: 'j1' } },
    );
    expect(task.runNoWait).not.toHaveBeenCalled();
  });

  it('add: without a job id (retries) generates a unique one', async () => {
    const service = buildService();

    const a = await service.add({ a: 1 });
    const b = await service.add({ a: 1 });

    expect(a.id).toMatch(/^retry-/);
    expect(a.id).not.toBe(b.id);
  });

  it('run: hands the handler the Yew job id, data and attempt count, then emits active and completed', async () => {
    const service = buildService();
    const handler = jest.fn().mockResolvedValue({ outputCount: 1 });
    service.process(handler);
    const events: string[] = [];
    service.on('active', () => events.push('active'));
    service.on('completed', (_job, result) =>
      events.push(`completed:${result.outputCount}`),
    );
    await service.add({}, { jobId: 'x' }); // forces task declaration

    const output = await taskOptions.fn({ a: 1 }, ctx({ yewJobId: 'j1' }, 2));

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
    await service.add({}, { jobId: 'x' });

    await expect(taskOptions.fn({}, ctx({ yewJobId: 'j1' }))).resolves.toEqual(
      {},
    );
  });

  it('run: a thrown error emits failed and is rethrown so Hatchet retries', async () => {
    const service = buildService();
    service.process(jest.fn().mockRejectedValue(new Error('boom')));
    const failed = jest.fn();
    service.on('failed', failed);
    await service.add({}, { jobId: 'x' });

    await expect(taskOptions.fn({}, ctx({ yewJobId: 'j1' }))).rejects.toThrow(
      'boom',
    );
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'j1' }),
      expect.any(Error),
    );
  });

  it('run: falls back to the Hatchet run id when metadata has no Yew job id', async () => {
    const service = buildService();
    const handler = jest.fn().mockResolvedValue({});
    service.process(handler);
    await service.add({}, { jobId: 'x' });

    await taskOptions.fn({}, ctx({}));

    expect(handler.mock.calls[0][0].id).toBe('hatchet-run-1');
  });

  it('getLiveJobIds: pages through queued and running runs and returns their Yew job ids', async () => {
    const service = buildService();
    const fullPage = Array.from({ length: 1000 }, (_, i) => ({
      additionalMetadata: { yewJobId: `j${i}` },
    }));
    runsList.mockResolvedValueOnce({ rows: fullPage }).mockResolvedValueOnce({
      rows: [{ additionalMetadata: { yewJobId: 'last' } }, {}],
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

    expect(hatchet.worker).toHaveBeenCalledWith('yew-task-runner', {
      workflows: [task],
      slots: 6,
    });
    expect(worker.start).toHaveBeenCalled();

    await service.onModuleDestroy();
    expect(worker.stop).toHaveBeenCalled();
  });
});
