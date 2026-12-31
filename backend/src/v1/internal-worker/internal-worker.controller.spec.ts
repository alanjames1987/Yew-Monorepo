import { ForbiddenException } from '@nestjs/common';

import { InternalWorkerController } from './internal-worker.controller';
import { WorkerTokenGuard } from './worker-token.guard';

// Internal worker API (Epic Ur41rC5J, Phase 3 step 4).

let mockToken = 'worker-secret';
jest.mock('../../common/config/secrets', () => ({
  get WORKER_API_TOKEN() {
    return mockToken;
  },
}));

const contextWith = (headers: Record<string, any>) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  }) as any;

describe('WorkerTokenGuard', () => {
  afterEach(() => {
    mockToken = 'worker-secret';
  });

  it('allows the configured token', () => {
    expect(
      new WorkerTokenGuard().canActivate(
        contextWith({ 'x-canknowpy-worker-token': 'worker-secret' }),
      ),
    ).toBe(true);
  });

  it('refuses a wrong or missing token', () => {
    const guard = new WorkerTokenGuard();
    expect(() =>
      guard.canActivate(contextWith({ 'x-canknowpy-worker-token': 'nope' })),
    ).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contextWith({}))).toThrow(
      ForbiddenException,
    );
  });

  it('refuses everything when no token is configured', () => {
    mockToken = '';
    expect(() =>
      new WorkerTokenGuard().canActivate(
        contextWith({ 'x-canknowpy-worker-token': '' }),
      ),
    ).toThrow(ForbiddenException);
  });
});

describe('InternalWorkerController', () => {
  function build() {
    const contentService = {
      readMany: jest.fn().mockResolvedValue({
        results: [{ externalId: 'a' }, { externalId: null }],
      }),
      readLatestByExternalIds: jest.fn().mockResolvedValue(
        new Map([
          [
            'a',
            {
              externalTimestamp: null,
              createdAt: new Date('2026-11-19T00:00:00Z'),
              content: { x: 1 },
              searchableText: 's',
            },
          ],
        ]),
      ),
      readKnownExternalIdsByPrefix: jest
        .fn()
        .mockResolvedValue(new Set(['jellyfin:1:1:2'])),
    };
    const integrationConfigService = {
      getCredentialsForInjection: jest.fn().mockResolvedValue({ k: 'v' }),
    };
    const userIntegrationService = { updateOne: jest.fn() };
    const credentialService = {
      tryAcquireRefreshLock: jest.fn(),
      completeRefresh: jest.fn().mockResolvedValue(true),
      releaseRefreshLock: jest.fn(),
      isRefreshLocked: jest.fn(),
      readCredentials: jest.fn().mockResolvedValue({ at: 'fresh' }),
    };
    const taskRunner = { emit: jest.fn() };
    const resultIngest = { apply: jest.fn().mockResolvedValue(undefined) };
    const controller = new InternalWorkerController(
      contentService as any,
      integrationConfigService as any,
      userIntegrationService as any,
      credentialService as any,
      { logWithContext: jest.fn() } as any,
      { getLoggingContext: () => ({}) } as any,
      taskRunner as any,
      resultIngest as any,
    );
    return {
      controller,
      taskRunner,
      resultIngest,
      contentService,
      integrationConfigService,
      userIntegrationService,
      credentialService,
    };
  }

  it('content/exists returns the found external ids for that integration', async () => {
    const { controller, contentService } = build();
    await expect(
      controller.contentExists({
        userIntegrationId: 'ui-1',
        externalIds: ['a', 'b'],
      }),
    ).resolves.toEqual({ externalIds: ['a'] });
    expect(contentService.readMany).toHaveBeenCalledWith({
      caller: expect.objectContaining({ kind: 'system' }),
      inUserIntegrationIds: ['ui-1'],
      inExternalIds: ['a', 'b'],
    });
  });

  it('content/states maps the latest rows', async () => {
    const { controller } = build();
    const { states } = await controller.contentStates({
      userIntegrationId: 'ui-1',
      externalIds: ['a'],
    });
    expect(states).toEqual([
      {
        externalId: 'a',
        externalTimestamp: null,
        createdAt: new Date('2026-11-19T00:00:00Z'),
        content: { x: 1 },
        searchableText: 's',
      },
    ]);
  });

  it('content/known-external-ids returns an array', async () => {
    const { controller } = build();
    await expect(
      controller.knownExternalIds({
        userIntegrationId: 'ui-1',
        prefix: 'jellyfin:',
      }),
    ).resolves.toEqual({ externalIds: ['jellyfin:1:1:2'] });
  });

  it('integration-config and sync-status call through', async () => {
    const { controller, integrationConfigService, userIntegrationService } =
      build();
    await expect(
      controller.integrationConfig({
        userId: 'u-1',
        integrationDomain: 'gmail',
      }),
    ).resolves.toEqual({ config: { k: 'v' } });
    expect(
      integrationConfigService.getCredentialsForInjection,
    ).toHaveBeenCalledWith('u-1', null, 'gmail');

    await controller.syncStatus({
      userIntegrationId: 'ui-1',
      syncStatus: 'error' as any,
    });
    expect(userIntegrationService.updateOne).toHaveBeenCalledWith({
      caller: expect.objectContaining({ kind: 'system' }),
      id: 'ui-1',
      syncStatus: 'error',
    });
  });

  it('oauth endpoints drive the CredentialService lock steps', async () => {
    const { controller, credentialService } = build();

    credentialService.tryAcquireRefreshLock.mockResolvedValueOnce(null);
    await expect(
      controller.oauthAcquire({ userIntegrationId: 'ui-1' }),
    ).resolves.toEqual({ acquired: false });

    credentialService.tryAcquireRefreshLock.mockResolvedValueOnce({
      lockValue: 'L1',
      credentials: { rt: 'r' },
    });
    await expect(
      controller.oauthAcquire({ userIntegrationId: 'ui-1' }),
    ).resolves.toEqual({
      acquired: true,
      lockValue: 'L1',
      credentials: { rt: 'r' },
    });

    await expect(
      controller.oauthComplete({
        userIntegrationId: 'ui-1',
        lockValue: 'L1',
        credentials: { at: 'n' },
      }),
    ).resolves.toEqual({ saved: true });
    expect(credentialService.completeRefresh).toHaveBeenCalledWith(
      'ui-1',
      'L1',
      { at: 'n' },
    );

    credentialService.isRefreshLocked.mockResolvedValueOnce(true);
    await expect(
      controller.oauthStatus({ userIntegrationId: 'ui-1' }),
    ).resolves.toEqual({ locked: true });
    credentialService.isRefreshLocked.mockResolvedValueOnce(false);
    await expect(
      controller.oauthStatus({ userIntegrationId: 'ui-1' }),
    ).resolves.toEqual({ locked: false, credentials: { at: 'fresh' } });
  });

  it('task-event re-emits on the task runner for the ledger', () => {
    const { controller, taskRunner } = build();
    const job = { id: 'job-1', data: { a: 1 }, attemptsMade: 2 };

    controller.taskEvent({ event: 'active', job });
    controller.taskEvent({
      event: 'completed',
      job,
      result: { outputCount: 3 },
    });
    controller.taskEvent({ event: 'failed', job, error: 'boom' });

    expect(taskRunner.emit).toHaveBeenNthCalledWith(1, 'active', job);
    expect(taskRunner.emit).toHaveBeenNthCalledWith(2, 'completed', job, {
      outputCount: 3,
    });
    expect(taskRunner.emit.mock.calls[2][0]).toBe('failed');
    expect(taskRunner.emit.mock.calls[2][2]).toEqual(new Error('boom'));
  });

  it('results applies the message with its jobId as logging context', async () => {
    const { controller, resultIngest } = build();
    const { ContextService } = jest.requireActual(
      '../../common/context/context.service',
    );
    let seen: any;
    resultIngest.apply.mockImplementation(async () => {
      seen = new ContextService().getLoggingContext();
    });
    const message = {
      jobId: 'job-7',
      userIntegrationId: 'ui-1',
      jobData: { userId: 'user-1' },
      output: [],
    };

    await expect(controller.results(message)).resolves.toEqual({
      applied: true,
    });
    expect(resultIngest.apply).toHaveBeenCalledWith(message);
    expect(seen).toMatchObject({ jobId: 'job-7', userId: 'user-1' });
  });

  it('results rejects a malformed body', async () => {
    const { controller, resultIngest } = build();
    await expect(controller.results({ jobId: 'x' })).rejects.toThrow(
      /requires jobId/,
    );
    expect(resultIngest.apply).not.toHaveBeenCalled();
  });
});
