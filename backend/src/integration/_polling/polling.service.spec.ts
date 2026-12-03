/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file tests `PollingService.saveOutput`, `PollingService.updateLastSyncAt`
 * and `PollingService.updateSyncState` against a NestJS `TestingModule` where
 * `UserIntegrationService` and `ContentReconciliationService` are both
 * replaced with `jest.fn()` mocks. `saveOutput` only does batch-level
 * bookkeeping now (parent lookup, filtering outputs without a stable id,
 * wrapping failures) - the actual create/update/delete decision per output
 * lives in `ContentReconciliationService` and is tested in
 * content-reconciliation.service.spec.ts instead.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. beforeEach - builds a fresh TestingModule with PollingService as the
 *    real class under test, and mock providers for CustomLoggerService,
 *    ContextService, UserIntegrationService, ContentReconciliationService.
 *      - UserIntegrationService.readOne is mocked to resolve { id: 'ui-1',
 *        userId: 'u-1', integrationDomain: 'crawler' } - the parent lookup
 *        saveOutput does at the top of every call.
 *      - ContentReconciliationService.reconcile resolves { savedCount: 1 }.
 *
 * 2. 'passes outputs with a stable id through to reconcile, scoped to the
 *    looked-up user-integration'
 *    Calls service.saveOutput('ui-1', '1.0.0', [outputs]) with one output
 *    that has code: 500 but a real id and a timestamp. Asserts
 *    contentReconciliationService.reconcile was called with the
 *    user-integration object from readOne, the integrationVersion, and the
 *    outputs array unchanged. Confirms saveOutput forwards by id presence,
 *    not by HTTP status code, and doesn't transform outputs itself anymore.
 *
 * 3. 'skips outputs without id without calling reconcile'
 *    Same call shape, but the output has code: 200 and no id field. Asserts
 *    contentReconciliationService.reconcile was NOT called - this is the
 *    outputsWithIds.length === 0 early-return path.
 *
 * 4. 'wraps a reconcile failure as OutputSaveFailedError'
 *    reconcile rejects; asserts saveOutput rethrows OutputSaveFailedError
 *    wrapping it.
 *
 * 5. 'recomputes nextSyncAt from now + pollIntervalMinutes when marking sync
 *    complete'
 *    Freezes time via jest.useFakeTimers().setSystemTime(...), calls
 *    service.updateLastSyncAt('ui-1', 5), and asserts
 *    userIntegrationService.updateOne was called with { id: 'ui-1',
 *    lastSyncAt: <frozen now>, nextSyncAt: <frozen now + 5 minutes> } -
 *    verifies the exact minute-to-millisecond math in
 *    PollingService.updateLastSyncAt.
 *
 * 6. 'merges returned syncState into the stored sync_state'
 *    readOne resolves an existing syncState; updateSyncState must keep
 *    untouched keys, overwrite returned ones, and keep explicit nulls (how
 *    an integration clears a key).
 */

import { Test, TestingModule } from '@nestjs/testing';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

import { PollingService } from './polling.service';
import { ContentReconciliationService } from './content-reconciliation.service';
import { OutputSaveFailedError } from './polling.error';

describe('PollingService', () => {
  let service: PollingService;
  let userIntegrationService: UserIntegrationService;
  let contentReconciliationService: ContentReconciliationService;

  const userIntegration = {
    id: 'ui-1',
    userId: 'u-1',
    integrationDomain: 'crawler',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PollingService,
        {
          provide: CustomLoggerService,
          useValue: {
            logWithContext: jest.fn(),
            errorWithContext: jest.fn(),
            warnWithContext: jest.fn(),
          },
        },
        {
          provide: ContextService,
          useValue: {
            getLoggingContext: jest.fn().mockReturnValue({}),
          },
        },
        {
          provide: UserIntegrationService,
          useValue: {
            updateOne: jest.fn(),
            readOne: jest.fn().mockResolvedValue(userIntegration),
          },
        },
        {
          provide: ContentReconciliationService,
          useValue: {
            reconcile: jest.fn().mockResolvedValue({ savedCount: 1 }),
          },
        },
      ],
    }).compile();

    service = module.get<PollingService>(PollingService);
    userIntegrationService = module.get<UserIntegrationService>(
      UserIntegrationService,
    );
    contentReconciliationService = module.get<ContentReconciliationService>(
      ContentReconciliationService,
    );
  });

  it('passes outputs with a stable id through to reconcile, scoped to the looked-up user-integration', async () => {
    const outputs = [
      {
        code: 500,
        id: 'https://example.com/error',
        content: { statusCode: 500 },
        timestamp: new Date('2026-01-01T00:00:00.000Z'),
        searchableText: 'error page',
      } as any,
    ];

    await service.saveOutput('ui-1', '1.0.0', outputs);

    expect(contentReconciliationService.reconcile).toHaveBeenCalledWith(
      userIntegration,
      '1.0.0',
      outputs,
    );
  });

  it('skips outputs without id without calling reconcile', async () => {
    await service.saveOutput('ui-1', '1.0.0', [
      {
        code: 200,
        content: { ok: true },
        searchableText: 'ok',
      } as any,
    ]);

    expect(contentReconciliationService.reconcile).not.toHaveBeenCalled();
  });

  it('wraps a reconcile failure as OutputSaveFailedError', async () => {
    (contentReconciliationService.reconcile as jest.Mock).mockRejectedValue(
      new Error('db exploded'),
    );

    await expect(
      service.saveOutput('ui-1', '1.0.0', [
        { code: 200, id: 'x', content: {}, searchableText: '' } as any,
      ]),
    ).rejects.toThrow(OutputSaveFailedError);
  });

  it('recomputes nextSyncAt from now + pollIntervalMinutes when marking sync complete', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    await service.updateLastSyncAt('ui-1', 5);

    expect(userIntegrationService.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'ui-1',
        lastSyncAt: new Date('2026-01-01T00:00:00.000Z'),
        nextSyncAt: new Date('2026-01-01T00:05:00.000Z'),
      }),
    );

    jest.useRealTimers();
  });

  it('merges returned syncState into the stored sync_state', async () => {
    (userIntegrationService.readOne as jest.Mock).mockResolvedValueOnce({
      id: 'ui-1',
      syncState: { syncToken: 'old', windowEnd: '2026-01-01', other: 'kept' },
    });

    await service.updateSyncState('ui-1', {
      syncToken: 'new',
      windowEnd: null,
    });

    expect(userIntegrationService.updateOne).toHaveBeenCalledWith({
      caller: expect.objectContaining({ kind: 'system' }),
      id: 'ui-1',
      syncState: { syncToken: 'new', windowEnd: null, other: 'kept' },
    });
  });
});
