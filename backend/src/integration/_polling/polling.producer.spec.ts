import { PollingProducer } from './polling.producer';

// Characterization tests for PollingProducer (Epic Ur41rC5J). Written in
// Phase 0 against Bull to pin the queue contract - job data, ids, priority,
// retries, ledger reservation - then adapted in Phase 1 to the Hatchet-backed
// TaskRunnerService. Only the fake changed shape (add(data, opts) instead of
// add(name, data, opts)); every behavioural assertion is the same unless a
// comment says otherwise. No Hatchet or Redis needed.

function buildProducer() {
  const handlers: Record<string, (...args: any[]) => any> = {};
  let nextId = 1;
  const queue = {
    add: jest.fn(async (_data: any, opts: any = {}) => ({
      id: opts.jobId ?? String(nextId++),
    })),
    on: jest.fn((event: string, handler: (...args: any[]) => any) => {
      handlers[event] = handler;
    }),
    getJobCounts: jest.fn(),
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

// Phase 1: attempts/backoff (3 attempts, exponential 2s) moved from each
// add() call to the Hatchet task definition (TaskRunnerService), so add()
// options carry only the job id, priority and delay.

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
        { jobId: START_ID, priority: 1 },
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

  // HWv2Byly: the on-demand "Sync now" endpoint reports whether a start
  // was actually queued, so both start paths return it.
  describe('start paths report whether they queued', () => {
    it('createInitialPollTask returns true when queued, false when skipped or deduped', async () => {
      const queued = buildProducer();
      await expect(
        queued.producer.createInitialPollTask(integration),
      ).resolves.toBe(true);

      const noCreds = buildProducer();
      await expect(
        noCreds.producer.createInitialPollTask({
          ...integration,
          credentials: {},
        }),
      ).resolves.toBe(false);

      const deduped = buildProducer();
      deduped.taskService.createQueued.mockResolvedValue(false);
      await expect(
        deduped.producer.createInitialPollTask(integration),
      ).resolves.toBe(false);
    });

    it('createForcedPollTask returns true when queued, false when deduped', async () => {
      const queued = buildProducer();
      await expect(
        queued.producer.createForcedPollTask(integration),
      ).resolves.toBe(true);

      const deduped = buildProducer();
      deduped.taskService.createQueued.mockResolvedValue(false);
      await expect(
        deduped.producer.createForcedPollTask(integration),
      ).resolves.toBe(false);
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
        expect.objectContaining({
          task: { type: 'start', payload: {} },
          currentPriority: 1,
          retryCount: 0,
          forceRefetch: true,
          credentials: integration.credentials,
        }),
        { jobId: `${START_ID}-force`, priority: 1 },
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
        {
          ...parent,
          task: crawlTask,
          currentPriority: 2,
          retryCount: 0,
        },
        { jobId, priority: 2 },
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

      expect(queue.add.mock.calls[0][1].priority).toBe(10);
      expect(queue.add.mock.calls[1][1].priority).toBe(6);
    });

    it('carries the -force suffix down a forced chain', async () => {
      const { producer, queue } = buildProducer();

      await producer.enqueueFollowUpTasks({ ...parent, forceRefetch: true }, [
        crawlTask as any,
      ]);

      expect(queue.add.mock.calls[0][1].jobId).toBe(
        'crawler-ui-1-crawlPage-m2zlaw-force',
      );
      expect(queue.add.mock.calls[0][0].forceRefetch).toBe(true);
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
      expect(queue.add.mock.calls[0][0].task).toEqual(other);
    });

    it('gives the same task the same job id and a different payload a different one', async () => {
      const { producer, queue } = buildProducer();
      const other = { type: 'crawlPage', payload: { url: 'https://a.test/y' } };

      await producer.enqueueFollowUpTasks(parent, [crawlTask as any]);
      await producer.enqueueFollowUpTasks(parent, [crawlTask as any]);
      await producer.enqueueFollowUpTasks(parent, [other as any]);

      const ids = queue.add.mock.calls.map((call) => call[1].jobId);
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
        { ...jobData, retryCount: 2 },
        // BEHAVIOUR CHANGE (Phase 1): was attempts: 1. Retries are now a
        // task-level setting, so a retry run also gets 3 attempts.
        { priority: 4, delayMs: 4000 },
      );
    });

    it('clamps a negative delay to 0 and defaults priority to 5', async () => {
      const { producer, queue } = buildProducer();

      await producer.enqueueRetryTask({ userIntegrationId: 'ui-1' }, -50);

      expect(queue.add.mock.calls[0][0].retryCount).toBe(1);
      expect(queue.add.mock.calls[0][1]).toEqual({
        priority: 5,
        delayMs: 0,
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

    // BEHAVIOUR CHANGE (Phase 1): Hatchet manages run retention and never
    // blocks a new run on an old run's id, so the Bull cleanup sweep, the
    // startup clean and the 'duplicated' self-heal are gone. cleanFinishedJobs
    // stays (the scheduler cron calls it) as a no-op.
    it('cleanFinishedJobs is a no-op', async () => {
      const { producer } = buildProducer();

      await expect(producer.cleanFinishedJobs(1000, 'test')).resolves.toEqual({
        completedRemoved: 0,
        failedRemoved: 0,
      });
    });

    it('onModuleInit only listens for failed attempts (for logging)', () => {
      const { producer, handlers, logger } = buildProducer();

      producer.onModuleInit();

      expect(Object.keys(handlers)).toEqual(['failed']);
      handlers.failed(
        { id: 'j1', data: { userIntegrationId: 'ui-1', task: { type: 'x' } } },
        new Error('boom'),
      );
      expect(logger.errorWithContext).toHaveBeenCalled();
    });
  });
});
