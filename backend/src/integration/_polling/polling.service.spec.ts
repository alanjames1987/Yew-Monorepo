/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file tests `PollingService.saveOutput`, `PollingService.updateLastSyncAt`
 * and `PollingService.updateSyncState`
 * against a NestJS `TestingModule` where `UserIntegrationService`,
 * `UserIntegrationContentService`, `ElasticsearchContentService`, and
 * `EmbeddingIndexerService` are all replaced with `jest.fn()` mocks. It
 * checks that an output with a real `id` field gets passed to
 * `UserIntegrationContentService.createOne`, that an output without one is
 * skipped entirely, and that `updateLastSyncAt` computes the correct
 * `nextSyncAt` from the current time plus `pollIntervalMinutes`.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. beforeEach - builds a fresh TestingModule with PollingService as the
 *    real class under test, and mock providers for CustomLoggerService,
 *    ContextService, UserIntegrationService, UserIntegrationContentService,
 *    ElasticsearchContentService, EmbeddingIndexerService.
 *      - UserIntegrationService.readOne is mocked to resolve { id: 'ui-1',
 *        userId: 'u-1', integrationDomain: 'crawler' } - this is the parent
 *        lookup saveOutput now does at the top of every call (see
 *        polling.service.ts step 1a) to derive userId/integrationDomain, so
 *        every test implicitly gets those two values from here rather than
 *        passing them as arguments.
 *      - UserIntegrationContentService.createOne resolves { id: 'content-1',
 *        userIntegrationId: 'ui-1' }.
 *
 * 2. 'persists non-200 outputs when they have a stable id'
 *    Calls service.saveOutput('ui-1', '1.0.0', [outputs]) with one output
 *    that has code: 500 but a real id ('https://example.com/error') and a
 *    timestamp. Asserts contentService.createOne was called with an object
 *    containing userIntegrationId: 'ui-1', userId: 'u-1' (from the mocked
 *    readOne, not the call args), integrationDomain: 'crawler' (same),
 *    integrationVersion: '1.0.0', externalId matching the output's id, and
 *    searchableText passed through. Confirms saveOutput persists by id
 *    presence, not by HTTP status code.
 *
 * 3. 'skips outputs without id'
 *    Same call shape, but the output has code: 200 and no id field. Asserts
 *    contentService.createOne was NOT called - this is the
 *    outputsWithIds.length === 0 early-return path (polling.service.ts step
 *    1b).
 *
 * 4. 'recomputes nextSyncAt from now + pollIntervalMinutes when marking sync
 *    complete'
 *    Freezes time via jest.useFakeTimers().setSystemTime(...), calls
 *    service.updateLastSyncAt('ui-1', 5), and asserts
 *    userIntegrationService.updateOne was called with { id: 'ui-1',
 *    lastSyncAt: <frozen now>, nextSyncAt: <frozen now + 5 minutes> } -
 *    verifies the exact minute-to-millisecond math in
 *    PollingService.updateLastSyncAt.
 *
 * 5. 'merges returned syncState into the stored sync_state'
 *    readOne resolves an existing syncState; updateSyncState must keep
 *    untouched keys, overwrite returned ones, and keep explicit nulls (how
 *    an integration clears a key).
 */

import { Test, TestingModule } from '@nestjs/testing';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { ElasticsearchContentService } from '../../v1/user-integration-content/elasticsearch-content.service';
import { EmbeddingIndexerService } from '../../v1/user-integration-embedding-config/embedding-indexer.service';

import { PollingService } from './polling.service';

describe('PollingService', () => {
  let service: PollingService;
  let contentService: UserIntegrationContentService;
  let userIntegrationService: UserIntegrationService;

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
            readOne: jest.fn().mockResolvedValue({
              id: 'ui-1',
              userId: 'u-1',
              integrationDomain: 'crawler',
            }),
          },
        },
        {
          provide: UserIntegrationContentService,
          useValue: {
            readMany: jest.fn().mockResolvedValue({ results: [] }),
            readLatestByExternalIds: jest.fn().mockResolvedValue(new Map()),
            createOne: jest.fn().mockResolvedValue({
              id: 'content-1',
              userIntegrationId: 'ui-1',
            }),
          },
        },
        {
          provide: ElasticsearchContentService,
          useValue: {
            indexOne: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: EmbeddingIndexerService,
          useValue: {
            indexOne: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<PollingService>(PollingService);
    contentService = module.get<UserIntegrationContentService>(
      UserIntegrationContentService,
    );
    userIntegrationService = module.get<UserIntegrationService>(
      UserIntegrationService,
    );
  });

  it('persists non-200 outputs when they have a stable id', async () => {
    await service.saveOutput('ui-1', '1.0.0', [
      {
        code: 500,
        id: 'https://example.com/error',
        content: { statusCode: 500 },
        timestamp: new Date('2026-01-01T00:00:00.000Z'),
        searchableText: 'error page',
      } as any,
    ]);

    expect(contentService.createOne).toHaveBeenCalledWith(
      expect.objectContaining({
        userIntegrationId: 'ui-1',
        userId: 'u-1',
        integrationDomain: 'crawler',
        integrationVersion: '1.0.0',
        externalId: 'https://example.com/error',
        searchableText: 'error page',
      }),
    );
  });

  it('skips outputs without id', async () => {
    await service.saveOutput('ui-1', '1.0.0', [
      {
        code: 200,
        content: { ok: true },
        searchableText: 'ok',
      } as any,
    ]);

    expect(contentService.createOne).not.toHaveBeenCalled();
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
      id: 'ui-1',
      syncState: { syncToken: 'new', windowEnd: null, other: 'kept' },
    });
  });
});
