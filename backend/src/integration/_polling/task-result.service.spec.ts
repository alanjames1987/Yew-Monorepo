import { TaskOutputJson, TaskResultService } from './task-result.service';
import { pollingJobData } from './polling-job.fixture';

// TaskResultService.applyResult (Epic Ur41rC5J, Phase 3): the ORDER of the
// writes a finished task causes is the contract - save output, then
// syncState, then follow-ups, then lastSyncAt.

function build() {
  const pollingService = {
    saveOutput: jest.fn().mockResolvedValue(undefined),
    updateSyncState: jest.fn().mockResolvedValue(undefined),
    updateLastSyncAt: jest.fn().mockResolvedValue(undefined),
  };
  const pollingProducer = {
    enqueueFollowUpTasks: jest.fn().mockResolvedValue(undefined),
  };
  const service = new TaskResultService(
    pollingService as any,
    pollingProducer as any,
  );
  return { service, pollingService, pollingProducer };
}

const base = {
  jobId: 'job-1',
  taskType: 'start',
  jobData: pollingJobData(),
  userIntegrationId: 'ui-1',
  integrationVersion: '1.0.0',
  pollIntervalMinutes: 15,
};

describe('TaskResultService.applyResult', () => {
  it('saves output, then syncState, then follow-ups, then lastSyncAt', async () => {
    const { service, pollingService, pollingProducer } = build();
    const tasks = [{ type: 'next', payload: { page: 2 } }];

    await service.applyResult({
      ...base,
      output: [{ id: 'a', code: 200 }] as TaskOutputJson[],
      syncState: { cursor: 'c2' },
      tasks,
    });

    expect(pollingService.saveOutput).toHaveBeenCalledWith('ui-1', '1.0.0', [
      { id: 'a', code: 200 },
    ]);
    expect(pollingService.updateSyncState).toHaveBeenCalledWith('ui-1', {
      cursor: 'c2',
    });
    expect(pollingProducer.enqueueFollowUpTasks).toHaveBeenCalledWith(
      base.jobData,
      tasks,
    );
    expect(pollingService.updateLastSyncAt).toHaveBeenCalledWith('ui-1', 15);

    const order = [
      pollingService.saveOutput,
      pollingService.updateSyncState,
      pollingProducer.enqueueFollowUpTasks,
      pollingService.updateLastSyncAt,
    ].map((fn) => fn.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('does not touch syncState or lastSyncAt mid-chain with no output', async () => {
    const { service, pollingService, pollingProducer } = build();

    await service.applyResult({
      ...base,
      output: [],
      syncState: null,
      tasks: [{ type: 'next', payload: {} }],
    });

    expect(pollingService.saveOutput).not.toHaveBeenCalled();
    expect(pollingService.updateSyncState).not.toHaveBeenCalled();
    expect(pollingProducer.enqueueFollowUpTasks).toHaveBeenCalled();
    expect(pollingService.updateLastSyncAt).not.toHaveBeenCalled();
  });

  it('marks a terminal task with no output as synced', async () => {
    const { service, pollingService } = build();

    await service.applyResult({ ...base, output: [], tasks: [] });

    expect(pollingService.updateLastSyncAt).toHaveBeenCalledWith('ui-1', 15);
  });

  it('turns queued (JSON) timestamps back into Dates before saving', async () => {
    const { service, pollingService } = build();
    const when = new Date('2026-11-19T06:00:00.000Z');

    await service.applyResult({
      ...base,
      output: JSON.parse(
        JSON.stringify([{ id: 'a', timestamp: when }, { id: 'b' }]),
      ),
      tasks: [],
    });

    const saved = pollingService.saveOutput.mock.calls[0][2];
    expect(saved[0].timestamp).toBeInstanceOf(Date);
    expect(saved[0].timestamp.getTime()).toBe(when.getTime());
    expect(saved[1].timestamp).toBeUndefined();
  });

  it('stops at the first failure (a later step never runs past a failed save)', async () => {
    const { service, pollingService, pollingProducer } = build();
    pollingService.saveOutput.mockRejectedValue(new Error('db down'));

    await expect(
      service.applyResult({
        ...base,
        output: [{ id: 'a' }] as TaskOutputJson[],
        syncState: { cursor: 'c2' },
        tasks: [{ type: 'next', payload: {} }],
      }),
    ).rejects.toThrow('db down');

    expect(pollingService.updateSyncState).not.toHaveBeenCalled();
    expect(pollingProducer.enqueueFollowUpTasks).not.toHaveBeenCalled();
  });
});
