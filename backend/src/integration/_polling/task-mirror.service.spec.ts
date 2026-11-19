import { TaskMirrorService } from './task-mirror.service';

// Characterization tests for TaskMirrorService (Epic Ur41rC5J, Phase 0):
// how queue lifecycle events become task-ledger writes, and how the
// reconcile sweep finds the broker's live job ids. Fake queue; no Redis.

function buildMirror() {
  const handlers: Record<string, (...args: any[]) => any> = {};
  const queue = {
    on: jest.fn((event: string, handler: (...args: any[]) => any) => {
      handlers[event] = handler;
    }),
    getJob: jest.fn(),
    getJobs: jest.fn(),
  };
  const taskService = {
    recordQueued: jest.fn().mockResolvedValue(undefined),
    markActive: jest.fn().mockResolvedValue(undefined),
    markCompleted: jest.fn().mockResolvedValue(undefined),
    markFailed: jest.fn().mockResolvedValue(undefined),
    markStalled: jest.fn().mockResolvedValue(undefined),
    reconcileOrphanedLiveTasks: jest.fn().mockResolvedValue(undefined),
  };
  const logger = { errorWithContext: jest.fn() };
  const contextService = { getLoggingContext: jest.fn().mockReturnValue({}) };
  const mirror = new TaskMirrorService(
    queue as any,
    taskService as any,
    logger as any,
    contextService as any,
  );
  mirror.onModuleInit();
  return { mirror, queue, taskService, logger, handlers };
}

const job = {
  id: 42,
  attemptsMade: 1,
  data: {
    userId: 'user-1',
    userIntegrationId: 'ui-1',
    integrationDomain: 'jellyfin',
    credentials: { apiKey: 'secret' },
    config: { a: 1 },
    syncState: { s: 1 },
    task: { type: 'downloadSubtitle', payload: { itemId: 'abc' } },
    currentPriority: 3,
  },
};

// What every event writes: ids as strings, secrets stripped from payload.
const expectedInput = {
  bullJobId: '42',
  userId: 'user-1',
  userIntegrationId: 'ui-1',
  integrationDomain: 'jellyfin',
  taskType: 'downloadSubtitle',
  attemptsMade: 1,
  payload: {
    userId: 'user-1',
    userIntegrationId: 'ui-1',
    integrationDomain: 'jellyfin',
    task: { type: 'downloadSubtitle', payload: { itemId: 'abc' } },
    currentPriority: 3,
  },
};

describe('TaskMirrorService', () => {
  it('listens for exactly the five lifecycle events', () => {
    const { handlers } = buildMirror();
    expect(Object.keys(handlers).sort()).toEqual([
      'active',
      'completed',
      'failed',
      'stalled',
      'waiting',
    ]);
  });

  it('waiting: looks the job up by id and records it as queued', async () => {
    const { queue, taskService, handlers } = buildMirror();
    queue.getJob.mockResolvedValue(job);

    await handlers.waiting('42');

    expect(queue.getJob).toHaveBeenCalledWith('42');
    expect(taskService.recordQueued).toHaveBeenCalledWith(expectedInput);
  });

  it('waiting: does nothing if the job is already gone', async () => {
    const { queue, taskService, handlers } = buildMirror();
    queue.getJob.mockResolvedValue(null);

    await handlers.waiting('42');

    expect(taskService.recordQueued).not.toHaveBeenCalled();
  });

  it('active: marks the task active', async () => {
    const { taskService, handlers } = buildMirror();
    await handlers.active(job);
    expect(taskService.markActive).toHaveBeenCalledWith(expectedInput);
  });

  it('completed: marks completed with the job result counts', async () => {
    const { taskService, handlers } = buildMirror();
    await handlers.completed(job, { outputCount: 2, followUpTaskCount: 5 });
    expect(taskService.markCompleted).toHaveBeenCalledWith({
      ...expectedInput,
      outputCount: 2,
      followUpTaskCount: 5,
    });
  });

  it('failed: marks failed with the error message', async () => {
    const { taskService, handlers } = buildMirror();
    await handlers.failed(job, new Error('boom'));
    expect(taskService.markFailed).toHaveBeenCalledWith({
      ...expectedInput,
      error: 'boom',
    });
  });

  it('stalled: marks the task stalled', async () => {
    const { taskService, handlers } = buildMirror();
    await handlers.stalled(job);
    expect(taskService.markStalled).toHaveBeenCalledWith(expectedInput);
  });

  it('a ledger write failure is logged, never thrown into the queue', async () => {
    const { taskService, logger, handlers } = buildMirror();
    taskService.markActive.mockRejectedValue(new Error('db down'));

    await expect(handlers.active(job)).resolves.toBeUndefined();
    expect(logger.errorWithContext).toHaveBeenCalled();
  });

  it('reconcile: sends the live job ids (as strings) with a 5 minute grace window', async () => {
    const { mirror, queue, taskService } = buildMirror();
    queue.getJobs.mockResolvedValue([{ id: 7 }, null, { id: 'abc' }]);

    await mirror.reconcile();

    expect(queue.getJobs).toHaveBeenCalledWith([
      'waiting',
      'active',
      'delayed',
      'paused',
    ]);
    expect(taskService.reconcileOrphanedLiveTasks).toHaveBeenCalledWith(
      ['7', 'abc'],
      5 * 60 * 1000,
    );
  });

  it('reconcile: a broker failure is logged and the sweep is skipped', async () => {
    const { mirror, queue, taskService, logger } = buildMirror();
    queue.getJobs.mockRejectedValue(new Error('redis down'));

    await expect(mirror.reconcile()).resolves.toBeUndefined();
    expect(taskService.reconcileOrphanedLiveTasks).not.toHaveBeenCalled();
    expect(logger.errorWithContext).toHaveBeenCalled();
  });
});
