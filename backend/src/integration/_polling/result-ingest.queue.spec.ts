import { ConcurrencyLimitStrategy } from '@hatchet-dev/typescript-sdk/v1';

import { ContextService } from '../../common/context/context.service';
import {
  RESULT_INGEST_TASK_NAME,
  ResultIngestQueue,
} from './result-ingest.queue';
import { pollingJobData } from './polling-job.fixture';
import type { TaskOutputJson } from './task-result.service';

// ResultIngestQueue - the API side of the result channel (Epic Ur41rC5J,
// Phases 3-4): runs `ingest-integration-result`. Enqueueing is
// ResultSubmitter's job (result-submitter.spec.ts). HatchetClient is mocked.

const task = { runNoWait: jest.fn().mockResolvedValue({}) };
const worker = {
  start: jest.fn().mockReturnValue(new Promise(() => undefined)),
  stop: jest.fn().mockResolvedValue(undefined),
};
let taskOptions: any;
const hatchet = {
  task: jest.fn((opts: any) => {
    taskOptions = opts;
    return task;
  }),
  worker: jest.fn().mockResolvedValue(worker),
};

jest.mock('@hatchet-dev/typescript-sdk/v1', () => {
  const actual = jest.requireActual('@hatchet-dev/typescript-sdk/v1');
  return { ...actual, HatchetClient: { init: jest.fn(() => hatchet) } };
});

function build() {
  const taskResultService = {
    applyResult: jest.fn().mockResolvedValue(undefined),
  };
  const logger = {
    logWithContext: jest.fn(),
    warnWithContext: jest.fn(),
    errorWithContext: jest.fn(),
  };
  const queue = new ResultIngestQueue(
    taskResultService as any,
    logger as any,
    { getLoggingContext: jest.fn().mockReturnValue({}) } as any,
  );
  return { queue, taskResultService, logger };
}

const message = (outputBody = 'hello') => ({
  jobId: 'job-1',
  taskType: 'crawlPage',
  jobData: pollingJobData(),
  userIntegrationId: 'ui-1',
  integrationVersion: '1.0.0',
  pollIntervalMinutes: 15,
  output: [{ id: 'a', searchableText: outputBody }] as TaskOutputJson[],
  syncState: null,
  tasks: [],
});

beforeEach(() => {
  jest.clearAllMocks();
  task.runNoWait.mockResolvedValue({});
  taskOptions = undefined;
});

describe('ResultIngestQueue', () => {
  it('declares the task serialized per user-integration', async () => {
    const { queue } = build();

    await queue.onApplicationBootstrap();

    expect(taskOptions).toMatchObject({
      name: RESULT_INGEST_TASK_NAME,
      retries: 3,
      executionTimeout: '30m',
      scheduleTimeout: '168h',
      concurrency: {
        expression: 'input.userIntegrationId',
        maxRuns: 1,
        limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
      },
    });
  });

  it('the queued task applies the result through TaskResultService', async () => {
    const { queue, taskResultService } = build();
    await queue.onApplicationBootstrap();

    await expect(taskOptions.fn(message())).resolves.toEqual({});
    expect(taskResultService.applyResult).toHaveBeenCalledWith(message());
  });

  it('applies inside a logging context carrying the original jobId', async () => {
    const { queue, taskResultService } = build();
    let seen: any;
    taskResultService.applyResult.mockImplementation(async () => {
      seen = new ContextService().getLoggingContext();
    });
    await queue.onApplicationBootstrap();

    await taskOptions.fn(message(), { workflowRunId: () => 'hatchet-run-9' });

    expect(seen).toMatchObject({
      jobId: 'job-1',
      requestId: 'hatchet-run-9',
      userId: 'user-1',
    });
  });

  it('a failed apply is logged and rethrown so Hatchet retries it', async () => {
    const { queue, taskResultService, logger } = build();
    await queue.onApplicationBootstrap();
    taskResultService.applyResult.mockRejectedValue(new Error('db down'));

    await expect(taskOptions.fn(message())).rejects.toThrow('db down');
    expect(logger.errorWithContext).toHaveBeenCalled();
  });

  it('apply() applies a result directly (the internal API results endpoint)', async () => {
    const { queue, taskResultService } = build();

    await queue.apply(message());

    expect(taskResultService.applyResult).toHaveBeenCalledWith(message());
    expect(task.runNoWait).not.toHaveBeenCalled();
  });

  it('starts its worker on bootstrap and stops it on shutdown', async () => {
    const { queue } = build();

    await queue.onApplicationBootstrap();
    expect(hatchet.worker).toHaveBeenCalledWith('canknowpy-result-ingest', {
      workflows: [task],
      slots: 4,
    });
    expect(worker.start).toHaveBeenCalled();

    await queue.onModuleDestroy();
    expect(worker.stop).toHaveBeenCalled();
  });
});
