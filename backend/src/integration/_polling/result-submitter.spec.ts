import { ConcurrencyLimitStrategy } from '@hatchet-dev/typescript-sdk/v1';

import { ResultSubmitter } from './result-submitter';
import {
  MAX_QUEUED_RESULT_BYTES,
  RESULT_INGEST_TASK_NAME,
} from './result-ingest.task';
import { pollingJobData } from './polling-job.fixture';
import type { TaskOutputJson } from './task-result.service';

// ResultSubmitter - the integration worker's side of the result channel
// (Epic Ur41rC5J, Phase 4). HatchetClient is mocked.

const task = { runNoWait: jest.fn().mockResolvedValue({}) };
let taskOptions: any;
const hatchet = {
  task: jest.fn((opts: any) => {
    taskOptions = opts;
    return task;
  }),
  worker: jest.fn(),
};

jest.mock('@hatchet-dev/typescript-sdk/v1', () => {
  const actual = jest.requireActual('@hatchet-dev/typescript-sdk/v1');
  return { ...actual, HatchetClient: { init: jest.fn(() => hatchet) } };
});

function build() {
  const backendClient = { applyResult: jest.fn().mockResolvedValue(undefined) };
  const logger = {
    logWithContext: jest.fn(),
    warnWithContext: jest.fn(),
    errorWithContext: jest.fn(),
  };
  const submitter = new ResultSubmitter(
    backendClient as any,
    logger as any,
    { getLoggingContext: jest.fn().mockReturnValue({}) } as any,
  );
  return { submitter, backendClient, logger };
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

describe('ResultSubmitter', () => {
  it('queues the result on the shared ingest task definition', async () => {
    const { submitter, backendClient } = build();

    await expect(submitter.submit(message())).resolves.toBe('queued');

    expect(task.runNoWait).toHaveBeenCalledWith(message());
    expect(backendClient.applyResult).not.toHaveBeenCalled();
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
    // Enqueue-only: the worker never runs the ingest task itself.
    await expect(taskOptions.fn()).rejects.toThrow(/API process/);
    expect(hatchet.worker).not.toHaveBeenCalled();
  });

  it('sends an oversized result to the backend directly', async () => {
    const { submitter, backendClient } = build();
    const big = message('x'.repeat(MAX_QUEUED_RESULT_BYTES + 1));

    await expect(submitter.submit(big)).resolves.toBe('direct-too-large');

    expect(task.runNoWait).not.toHaveBeenCalled();
    expect(backendClient.applyResult).toHaveBeenCalledWith(big);
  });

  it('sends the result directly when queueing fails, so nothing is lost', async () => {
    const { submitter, backendClient, logger } = build();
    task.runNoWait.mockRejectedValue(new Error('engine unreachable'));

    await expect(submitter.submit(message())).resolves.toBe(
      'direct-enqueue-failed',
    );

    expect(backendClient.applyResult).toHaveBeenCalledWith(message());
    expect(logger.errorWithContext).toHaveBeenCalled();
  });

  it('propagates a failed direct apply so the task fails and retries', async () => {
    const { submitter, backendClient } = build();
    task.runNoWait.mockRejectedValue(new Error('engine unreachable'));
    backendClient.applyResult.mockRejectedValue(new Error('HTTP 500'));

    await expect(submitter.submit(message())).rejects.toThrow('HTTP 500');
  });
});
