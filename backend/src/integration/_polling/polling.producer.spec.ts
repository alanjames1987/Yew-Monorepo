import { PollingProducer } from './polling.producer';

// Characterization tests for PollingProducer (Epic Ur41rC5J, Phase 0).
// They pin today's exact queue contract - job name, data, ids, priority,
// retries, ledger reservation - so replacing Bull can be checked for
// "no behaviour change". Uses a fake queue; no Redis.

function buildProducer() {
  const handlers: Record<string, (...args: any[]) => any> = {};
  let nextId = 1;
  const queue = {
    add: jest.fn(async (_name: string, _data: any, opts: any = {}) => ({
      id: opts.jobId ?? String(nextId++),
    })),
    on: jest.fn((event: string, handler: (...args: any[]) => any) => {
      handlers[event] = handler;
    }),
    getJob: jest.fn(),
    getJobCounts: jest.fn(),
    clean: jest.fn(async () => []),
  };
  const logger = {
    logWithContext: jest.fn(),
    warnWithContext: jest.fn(),
    errorWithContext: jest.fn(),
    debugWithContext: jest.fn(),
  };
  const contextService = { getLoggingContext: jest.fn().mockReturnValue({}) };
  const taskService = { createQueued: jest.fn().mockResolvedValue(true) };
  const producer = new PollingProducer(
    queue as any,
    logger as any,
    contextService as any,
    taskService as any,
  );
  return { producer, queue, taskService, logger, handlers };
}

const integration = {
  id: 'ui-1',
  userId: 'user-1',
  integrationDomain: 'crawler',
  credentials: { seedUrl: 'https://a.test' },
  config: { c: 1 },
  syncState: { cursor: 'x' },
  pollIntervalMinutes: 15,
} as any;

// simpleHash(JSON.stringify({})) as computed by today's code.
const START_ID = 'crawler-ui-1-start-31e';

const RETRY_OPTS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 },
};

describe('PollingProducer', () => {
  describe('createInitialPollTask', () => {
    it('reserves a ledger row then enqueues a priority-1 start job', async () => {
      const { producer, queue, taskService } = buildProducer();

      await producer.createInitialPollTask(integration);

      expect(taskService.createQueued).toHaveBeenCalledWith({
        bullJobId: START_ID,
        userId: 'user-1',
        userIntegrationId: 'ui-1',
        integrationDomain: 'crawler',
        taskType: 'start',
        attemptsMade: 0,
        // credentials/config/syncState are never written to the ledger
        payload: {
          userIntegrationId: 'ui-1',
          userId: 'user-1',
          integrationDomain: 'crawler',
          pollIntervalMinutes: 15,
          task: { type: 'start', payload: {} },
          currentPriority: 1,
          retryCount: 0,
        },
      });
      expect(queue.add).toHaveBeenCalledTimes(1);
      expect(queue.add).toHaveBeenCalledWith(
        'run-integration-task',
        {
          userIntegrationId: 'ui-1',
          userId: 'user-1',
          integrationDomain: 'crawler',
          credentials: { seedUrl: 'https://a.test' },
          config: { c: 1 },
          syncState: { cursor: 'x' },
          pollIntervalMinutes: 15,
          task: { type: 'start', payload: {} },
          currentPriority: 1,
          retryCount: 0,
        },
        { jobId: START_ID, priority: 1, ...RETRY_OPTS },
      );
      expect(taskService.createQueued.mock.invocationCallOrder[0]).toBeLessThan(
        queue.add.mock.invocationCallOrder[0],
      );
    });

    it('skips (no ledger row, no job) when the integration has no credentials', async () => {
      const { producer, queue, taskService } = buildProducer();

      await producer.createInitialPollTask({ ...integration, credentials: {} });

      expect(taskService.createQueued).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('skips the enqueue when the ledger reports a live duplicate', async () => {
      const { producer, queue, taskService } = buildProducer();
      taskService.createQueued.mockResolvedValue(false);

      await producer.createInitialPollTask(integration);

      expect(queue.add).not.toHaveBeenCalled();
    });

    it('fails open: still enqueues when the ledger write throws', async () => {
      const { producer, queue, taskService } = buildProducer();
      taskService.createQueued.mockRejectedValue(new Error('db down'));

      await producer.createInitialPollTask(integration);

      expect(queue.add).toHaveBeenCalledTimes(1);
    });
  });

  describe('createForcedPollTask', () => {
    it('enqueues a start job with forceRefetch and a -force job id', async () => {
      const { producer, queue, taskService } = buildProducer();

      await producer.createForcedPollTask(integration);

      expect(taskService.createQueued).toHaveBeenCalledWith(
        expect.objectContaining({
          bullJobId: `${START_ID}-force`,
          taskType: 'start',
          payload: expect.objectContaining({ forceRefetch: true }),
        }),
      );
      expect(queue.add).toHaveBeenCalledWith(
        'run-integration-task',
        expect.objectContaining({
          task: { type: 'start', payload: {} },
          currentPriority: 1,
          retryCount: 0,
          forceRefetch: true,
          credentials: integration.credentials,
        }),
        { jobId: `${START_ID}-force`, priority: 1, ...RETRY_OPTS },
      );
    });

    it('skips the enqueue when a forced start is already live', async () => {
      const { producer, queue, taskService } = buildProducer();
      taskService.createQueued.mockResolvedValue(false);

      await producer.createForcedPollTask(integration);

      expect(queue.add).not.toHaveBeenCalled();
    });
  });

  describe('enqueueFollowUpTasks', () => {
    const parent = {
      userIntegrationId: 'ui-1',
      userId: 'user-1',
      integrationDomain: 'crawler',
      credentials: { seedUrl: 'https://a.test' },
      task: { type: 'start', payload: {} },
      currentPriority: 1,
      retryCount: 3,
    };
    const crawlTask = {
      type: 'crawlPage',
      payload: { url: 'https://a.test/x', depth: 1 },
    };

    it('enqueues each task one priority step lower, inheriting the parent job data', async () => {
      const { producer, queue, taskService } = buildProducer();

      await producer.enqueueFollowUpTasks(parent, [crawlTask as any]);

      const jobId = 'crawler-ui-1-crawlPage-m2zlaw';
      expect(taskService.createQueued).toHaveBeenCalledWith(
        expect.objectContaining({ bullJobId: jobId, taskType: 'crawlPage' }),
      );
      expect(queue.add).toHaveBeenCalledWith(
        'run-integration-task',
        {
          ...parent,
          task: crawlTask,
          currentPriority: 2,
          retryCount: 0,
        },
        { jobId, priority: 2, ...RETRY_OPTS },
      );
    });

    it('caps priority at 10 and defaults a missing priority to 5 (so 6)', async () => {
      const { producer, queue } = buildProducer();

      await producer.enqueueFollowUpTasks({ ...parent, currentPriority: 10 }, [
        crawlTask as any,
      ]);
      await producer.enqueueFollowUpTasks(
        { ...parent, currentPriority: undefined },
        [crawlTask as any],
      );

      expect(queue.add.mock.calls[0][2].priority).toBe(10);
      expect(queue.add.mock.calls[1][2].priority).toBe(6);
    });

    it('carries the -force suffix down a forced chain', async () => {
      const { producer, queue } = buildProducer();

      await producer.enqueueFollowUpTasks({ ...parent, forceRefetch: true }, [
        crawlTask as any,
      ]);

      expect(queue.add.mock.calls[0][2].jobId).toBe(
        'crawler-ui-1-crawlPage-m2zlaw-force',
      );
      expect(queue.add.mock.calls[0][1].forceRefetch).toBe(true);
    });

    it('skips only the deduped task and still enqueues the rest', async () => {
      const { producer, queue, taskService } = buildProducer();
      taskService.createQueued
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      const other = { type: 'crawlPage', payload: { url: 'https://a.test/y' } };

      await producer.enqueueFollowUpTasks(parent, [
        crawlTask as any,
        other as any,
      ]);

      expect(queue.add).toHaveBeenCalledTimes(1);
      expect(queue.add.mock.calls[0][1].task).toEqual(other);
    });

    it('gives the same task the same job id and a different payload a different one', async () => {
      const { producer, queue } = buildProducer();
      const other = { type: 'crawlPage', payload: { url: 'https://a.test/y' } };

      await producer.enqueueFollowUpTasks(parent, [crawlTask as any]);
      await producer.enqueueFollowUpTasks(parent, [crawlTask as any]);
      await producer.enqueueFollowUpTasks(parent, [other as any]);

      const ids = queue.add.mock.calls.map((call) => call[2].jobId);
      expect(ids[0]).toBe(ids[1]);
      expect(ids[2]).not.toBe(ids[0]);
    });
  });

  describe('enqueueRetryTask', () => {
    it('re-enqueues the same job data delayed, with retryCount+1 and no job id or ledger row', async () => {
      const { producer, queue, taskService } = buildProducer();
      const jobData = {
        userIntegrationId: 'ui-1',
        task: { type: 'crawlPage', payload: {} },
        currentPriority: 4,
        retryCount: 1,
      };

      await producer.enqueueRetryTask(jobData, 4000, 'HTTP 429');

      expect(taskService.createQueued).not.toHaveBeenCalled();
      expect(queue.add).toHaveBeenCalledWith(
        'run-integration-task',
        { ...jobData, retryCount: 2 },
        { priority: 4, attempts: 1, delay: 4000 },
      );
    });

    it('clamps a negative delay to 0 and defaults priority to 5', async () => {
      const { producer, queue } = buildProducer();

      await producer.enqueueRetryTask({ userIntegrationId: 'ui-1' }, -50);

      expect(queue.add.mock.calls[0][1].retryCount).toBe(1);
      expect(queue.add.mock.calls[0][2]).toEqual({
        priority: 5,
        attempts: 1,
        delay: 0,
      });
    });
  });

  describe('queue housekeeping', () => {
    it('getQueueCounts passes through the queue counts', async () => {
      const { producer, queue } = buildProducer();
      queue.getJobCounts.mockResolvedValue({ waiting: 3, active: 1 });

      await expect(producer.getQueueCounts()).resolves.toEqual({
        waiting: 3,
        active: 1,
      });
    });

    it('cleanFinishedJobs removes completed and failed jobs older than the grace period', async () => {
      const { producer, queue } = buildProducer();
      queue.clean
        .mockResolvedValueOnce(['a', 'b'] as any)
        .mockResolvedValueOnce(['c'] as any);

      const result = await producer.cleanFinishedJobs(1000, 'test');

      expect(queue.clean).toHaveBeenCalledWith(1000, 'completed');
      expect(queue.clean).toHaveBeenCalledWith(1000, 'failed');
      expect(result).toEqual({ completedRemoved: 2, failedRemoved: 1 });
    });

    it('onModuleInit registers error/failed/stalled/duplicated listeners and cleans with grace 0', async () => {
      const { producer, queue, handlers } = buildProducer();

      await producer.onModuleInit();

      expect(Object.keys(handlers).sort()).toEqual([
        'duplicated',
        'error',
        'failed',
        'stalled',
      ]);
      expect(queue.clean).toHaveBeenCalledWith(0, 'completed');
      expect(queue.clean).toHaveBeenCalledWith(0, 'failed');
    });

    it('duplicated self-heal removes a finished job blocking the id', async () => {
      const { producer, queue, handlers } = buildProducer();
      await producer.onModuleInit();
      const job = {
        getState: jest.fn().mockResolvedValue('completed'),
        remove: jest.fn(),
      };
      queue.getJob.mockResolvedValue(job);

      await handlers.duplicated('some-id');

      expect(queue.getJob).toHaveBeenCalledWith('some-id');
      expect(job.remove).toHaveBeenCalled();
    });

    it('duplicated self-heal leaves a live (waiting/active) job alone', async () => {
      const { producer, queue, handlers } = buildProducer();
      await producer.onModuleInit();
      const job = {
        getState: jest.fn().mockResolvedValue('waiting'),
        remove: jest.fn(),
      };
      queue.getJob.mockResolvedValue(job);

      await handlers.duplicated('some-id');

      expect(job.remove).not.toHaveBeenCalled();
    });
  });
});
