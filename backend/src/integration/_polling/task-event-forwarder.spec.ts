import { EventEmitter } from 'node:events';

import { TaskEventForwarder } from './task-event-forwarder';

// TaskEventForwarder (Epic Ur41rC5J, Phase 4): the worker's task lifecycle
// events reach the backend's task ledger over the internal worker API.

function build() {
  const taskRunner = new EventEmitter();
  const sent: any[] = [];
  const backendClient = {
    sendTaskEvent: jest.fn(async (message: any) => {
      sent.push(message);
    }),
  };
  const logger = { warnWithContext: jest.fn() };
  const forwarder = new TaskEventForwarder(
    taskRunner as any,
    backendClient as any,
    logger as any,
    { getLoggingContext: () => ({}) } as any,
  );
  forwarder.onModuleInit();
  return { taskRunner, backendClient, sent, logger, forwarder };
}

const job = {
  id: 'job-1',
  data: {
    userIntegrationId: 'ui-1',
    integrationDomain: 'gmail',
    credentials: { refresh_token: 'secret' },
    config: { a: 1 },
    syncState: { historyId: '9' },
    task: { type: 'start' },
  },
  attemptsMade: 0,
};

describe('TaskEventForwarder', () => {
  it('forwards each lifecycle event with secrets stripped', async () => {
    const { taskRunner, sent, forwarder } = build();

    taskRunner.emit('active', job);
    taskRunner.emit('completed', job, { outputCount: 3, followUpTaskCount: 1 });
    await forwarder.flush();

    expect(sent).toEqual([
      {
        event: 'active',
        job: {
          id: 'job-1',
          data: {
            userIntegrationId: 'ui-1',
            integrationDomain: 'gmail',
            task: { type: 'start' },
          },
          attemptsMade: 0,
        },
      },
      expect.objectContaining({
        event: 'completed',
        result: { outputCount: 3, followUpTaskCount: 1 },
      }),
    ]);
    expect(JSON.stringify(sent)).not.toContain('secret');
  });

  it('sends a failed event with the error message', async () => {
    const { taskRunner, sent, forwarder } = build();

    taskRunner.emit('failed', job, new Error('boom'));
    await forwarder.flush();

    expect(sent[0]).toMatchObject({ event: 'failed', error: 'boom' });
  });

  it('keeps one job in order even when an earlier send is slow', async () => {
    const { taskRunner, backendClient, sent, forwarder } = build();
    let release!: () => void;
    backendClient.sendTaskEvent.mockImplementationOnce(
      (message: any) =>
        new Promise<void>((resolve) => {
          release = () => {
            sent.push(message);
            resolve();
          };
        }),
    );

    taskRunner.emit('active', job);
    taskRunner.emit('completed', job, {});
    await new Promise((resolve) => setImmediate(resolve));
    expect(sent).toEqual([]); // 'completed' waits for 'active'

    release();
    await forwarder.flush();
    expect(sent.map((m) => m.event)).toEqual(['active', 'completed']);
  });

  it('logs, never throws, when a send fails - and later events still go', async () => {
    const { taskRunner, backendClient, sent, logger, forwarder } = build();
    backendClient.sendTaskEvent.mockRejectedValueOnce(new Error('HTTP 503'));

    taskRunner.emit('active', job);
    taskRunner.emit('completed', job, {});
    await forwarder.flush();

    expect(logger.warnWithContext).toHaveBeenCalledWith(
      expect.stringContaining('HTTP 503'),
      expect.anything(),
    );
    expect(sent.map((m) => m.event)).toEqual(['completed']);
  });
});
