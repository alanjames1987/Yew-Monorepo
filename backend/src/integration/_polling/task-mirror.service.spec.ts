import { TaskMirrorService } from './task-mirror.service';

// Characterization tests for TaskMirrorService (Epic Ur41rC5J): how queue
// lifecycle events become task-ledger writes, and how the reconcile sweep
// finds the broker's live job ids. Written against Bull in Phase 0, adapted
// to TaskRunnerService (Hatchet) in Phase 1: 'waiting' now carries the job
// instead of an id, and live ids come from getLiveJobIds(). No broker needed.

function buildMirror() {
  const handlers: Record<string, (...args: any[]) => any> = {};
  const queue = {
    on: jest.fn((event: string, handler: (...args: any[]) => any) => {
      handlers[event] = handler;
    }),
    getLiveJobIds: jest.fn(),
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
  // BEHAVIOUR CHANGE (Phase 1): no 'stalled' event. Hatchet re-runs a dead
  // worker's task elsewhere (which emits 'active' again); rows the broker no
  // longer owns are still retired to 'stalled' by the reconcile sweep.
  it('listens for the four lifecycle events', () => {
    const { handlers } = buildMirror();
    expect(Object.keys(handlers).sort()).toEqual([
      'active',
      'completed',
      'failed',
      'waiting',
    ]);
  });

  it('waiting: records the job as queued', async () => {
    const { taskService, handlers } = buildMirror();

    await handlers.waiting(job);

    expect(taskService.recordQueued).toHaveBeenCalledWith(expectedInput);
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

  it('a ledger write failure is logged, never thrown into the queue', async () => {
    const { taskService, logger, handlers } = buildMirror();
    taskService.markActive.mockRejectedValue(new Error('db down'));

    await expect(handlers.active(job)).resolves.toBeUndefined();
    expect(logger.errorWithContext).toHaveBeenCalled();
  });

  it('reconcile: sends the live job ids (as strings) with a 5 minute grace window', async () => {
    const { mirror, queue, taskService } = buildMirror();
    queue.getLiveJobIds.mockResolvedValue(['7', 'abc']);

    await mirror.reconcile();

    expect(queue.getLiveJobIds).toHaveBeenCalled();
    expect(taskService.reconcileOrphanedLiveTasks).toHaveBeenCalledWith(
      ['7', 'abc'],
      5 * 60 * 1000,
    );
  });

  it('reconcile: a broker failure is logged and the sweep is skipped', async () => {
    const { mirror, queue, taskService, logger } = buildMirror();
    queue.getLiveJobIds.mockRejectedValue(new Error('broker down'));

    await expect(mirror.reconcile()).resolves.toBeUndefined();
    expect(taskService.reconcileOrphanedLiveTasks).not.toHaveBeenCalled();
    expect(logger.errorWithContext).toHaveBeenCalled();
  });
});
