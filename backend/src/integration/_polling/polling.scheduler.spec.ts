import { PollingScheduler } from './polling.scheduler';

// Characterization tests for PollingScheduler (Epic Ur41rC5J, Phase 0): how
// due integrations become start tasks, and the queue housekeeping cron.

jest.mock('../../common/config/secrets', () => ({
  INTEGRATIONS_ENABLED: true,
}));

function buildScheduler() {
  const logger = {
    logWithContext: jest.fn(),
    warnWithContext: jest.fn(),
    errorWithContext: jest.fn(),
  };
  const contextService = { getLoggingContext: jest.fn().mockReturnValue({}) };
  const producer = {
    createInitialPollTask: jest.fn().mockResolvedValue(undefined),
    getQueueCounts: jest.fn().mockResolvedValue({ waiting: 0, active: 0 }),
    cleanFinishedJobs: jest.fn().mockResolvedValue({}),
  };
  const userIntegrationService = { readManyPolling: jest.fn() };
  const scheduler = new PollingScheduler(
    logger as any,
    contextService as any,
    producer as any,
    userIntegrationService as any,
  );
  return { scheduler, producer, userIntegrationService, logger };
}

const withCreds = (id: string) => ({
  id,
  integrationDomain: 'crawler',
  credentials: { seedUrl: 'https://a.test' },
});

describe('PollingScheduler', () => {
  it('creates a start task for every due integration with credentials', async () => {
    const { scheduler, producer, userIntegrationService } = buildScheduler();
    const due = [withCreds('a'), withCreds('b')];
    userIntegrationService.readManyPolling.mockResolvedValue(due);

    await scheduler.checkForDuePolls();

    expect(producer.createInitialPollTask).toHaveBeenCalledTimes(2);
    expect(producer.createInitialPollTask).toHaveBeenCalledWith(due[0]);
    expect(producer.createInitialPollTask).toHaveBeenCalledWith(due[1]);
    expect(producer.getQueueCounts).toHaveBeenCalled();
  });

  it('skips integrations without credentials', async () => {
    const { scheduler, producer, userIntegrationService } = buildScheduler();
    userIntegrationService.readManyPolling.mockResolvedValue([
      { ...withCreds('a'), credentials: {} },
      withCreds('b'),
    ]);

    await scheduler.checkForDuePolls();

    expect(producer.createInitialPollTask).toHaveBeenCalledTimes(1);
    expect(producer.createInitialPollTask.mock.calls[0][0].id).toBe('b');
  });

  it('keeps going when one integration fails to enqueue', async () => {
    const { scheduler, producer, userIntegrationService, logger } =
      buildScheduler();
    userIntegrationService.readManyPolling.mockResolvedValue([
      withCreds('a'),
      withCreds('b'),
    ]);
    producer.createInitialPollTask
      .mockRejectedValueOnce(new Error('redis down'))
      .mockResolvedValueOnce(undefined);

    await expect(scheduler.checkForDuePolls()).resolves.toBeUndefined();

    expect(producer.createInitialPollTask).toHaveBeenCalledTimes(2);
    expect(logger.errorWithContext).toHaveBeenCalled();
  });

  it('cleanup cron removes finished jobs older than 5 minutes', async () => {
    const { scheduler, producer } = buildScheduler();

    await scheduler.cleanupFinishedJobs();

    expect(producer.cleanFinishedJobs).toHaveBeenCalledWith(
      5 * 60 * 1000,
      'cron',
    );
  });
});
