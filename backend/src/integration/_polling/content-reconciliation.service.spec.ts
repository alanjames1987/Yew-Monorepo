/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * Tests `ContentReconciliationService.reconcile` against a NestJS
 * `TestingModule` where `UserIntegrationContentService`,
 * `OpenSearchContentService`, and `EmbeddingIndexerService` are all
 * replaced with `jest.fn()` mocks. Covers the five cases that matter:
 * a brand-new externalId (create), a changed existing externalId (update
 * in place, same row id), an unchanged externalId (no-op, no write at all),
 * an explicit `deleted: true` on a row that exists (soft-delete + cascade),
 * and `deleted: true` on an externalId with no existing row (no-op, no
 * error).
 */

import { Test, TestingModule } from '@nestjs/testing';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { OpenSearchContentService } from '../../v1/user-integration-content/opensearch-content.service';
import { EmbeddingIndexerService } from '../../v1/user-integration-embedding-config/embedding-indexer.service';
import { ContentChunkIndexerService } from '../../v1/search/chunking/content-chunk-indexer.service';
import { UserIntegrationContentDuplicateError } from '../../v1/user-integration-content/user-integration-content.error';

import { ContentReconciliationService } from './content-reconciliation.service';

describe('ContentReconciliationService', () => {
  let service: ContentReconciliationService;
  let contentService: UserIntegrationContentService;
  let openSearchContentService: OpenSearchContentService;
  let embeddingIndexerService: EmbeddingIndexerService;
  let contentChunkIndexerService: ContentChunkIndexerService;

  const userIntegration = {
    id: 'ui-1',
    userId: 'u-1',
    integrationDomain: 'crawler',
  } as any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContentReconciliationService,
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
          useValue: { getLoggingContext: jest.fn().mockReturnValue({}) },
        },
        {
          provide: UserIntegrationContentService,
          useValue: {
            readLatestByExternalIds: jest.fn().mockResolvedValue(new Map()),
            createOne: jest.fn().mockResolvedValue({
              id: 'content-new',
              userIntegrationId: 'ui-1',
            }),
            updateOne: jest.fn().mockResolvedValue({
              id: 'content-existing',
              userIntegrationId: 'ui-1',
            }),
            softDeleteOne: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OpenSearchContentService,
          useValue: {
            indexOne: jest.fn().mockResolvedValue(undefined),
            deleteOne: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: EmbeddingIndexerService,
          useValue: {
            indexOne: jest.fn().mockResolvedValue(undefined),
            deleteOne: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: ContentChunkIndexerService,
          useValue: {
            indexOne: jest.fn().mockResolvedValue(undefined),
            deleteOne: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<ContentReconciliationService>(
      ContentReconciliationService,
    );
    contentService = module.get<UserIntegrationContentService>(
      UserIntegrationContentService,
    );
    openSearchContentService = module.get<OpenSearchContentService>(
      OpenSearchContentService,
    );
    embeddingIndexerService = module.get<EmbeddingIndexerService>(
      EmbeddingIndexerService,
    );
    contentChunkIndexerService = module.get<ContentChunkIndexerService>(
      ContentChunkIndexerService,
    );
  });

  it('creates a row for a brand-new externalId and indexes it', async () => {
    const output = {
      id: 'ext-1',
      content: { title: 't', body: 'b', source: 's', metadata: {} },
      searchableText: 'b',
    } as any;

    const { savedCount } = await service.reconcile(userIntegration, '1.0.0', [
      output,
    ]);

    expect(contentService.createOne).toHaveBeenCalledWith(
      expect.objectContaining({
        userIntegrationId: 'ui-1',
        externalId: 'ext-1',
      }),
    );
    expect(contentService.updateOne).not.toHaveBeenCalled();
    expect(openSearchContentService.indexOne).toHaveBeenCalledWith({
      id: 'content-new',
      userIntegrationId: 'ui-1',
    });
    expect(embeddingIndexerService.indexOne).toHaveBeenCalled();
    expect(savedCount).toBe(1);
  });

  it('updates an existing row in place when its content changed', async () => {
    (contentService.readLatestByExternalIds as jest.Mock).mockResolvedValue(
      new Map([
        [
          'ext-1',
          {
            id: 'content-existing',
            userIntegrationId: 'ui-1',
            externalTimestamp: new Date('2026-01-01T00:00:00.000Z'),
            searchableText: 'old text',
            content: { title: 'old', body: 'old', source: '', metadata: {} },
          },
        ],
      ]),
    );

    const output = {
      id: 'ext-1',
      timestamp: new Date('2026-01-02T00:00:00.000Z'),
      content: { title: 'new', body: 'new', source: '', metadata: {} },
      searchableText: 'new text',
    } as any;

    const { savedCount } = await service.reconcile(userIntegration, '1.0.0', [
      output,
    ]);

    expect(contentService.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'content-existing' }),
    );
    expect(contentService.createOne).not.toHaveBeenCalled();
    expect(savedCount).toBe(1);
  });

  it('does not write anything when nothing changed', async () => {
    (contentService.readLatestByExternalIds as jest.Mock).mockResolvedValue(
      new Map([
        [
          'ext-1',
          {
            id: 'content-existing',
            userIntegrationId: 'ui-1',
            externalTimestamp: new Date('2026-01-01T00:00:00.000Z'),
            searchableText: 'same text',
            content: { title: 'same', body: 'same', source: '', metadata: {} },
          },
        ],
      ]),
    );

    const output = {
      id: 'ext-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
      content: { title: 'same', body: 'same', source: '', metadata: {} },
      searchableText: 'same text',
    } as any;

    const { savedCount } = await service.reconcile(userIntegration, '1.0.0', [
      output,
    ]);

    expect(contentService.createOne).not.toHaveBeenCalled();
    expect(contentService.updateOne).not.toHaveBeenCalled();
    expect(openSearchContentService.indexOne).not.toHaveBeenCalled();
    expect(savedCount).toBe(0);
  });

  it('soft-deletes an existing row and cascades the delete when deleted is true', async () => {
    (contentService.readLatestByExternalIds as jest.Mock).mockResolvedValue(
      new Map([
        ['ext-1', { id: 'content-existing', userIntegrationId: 'ui-1' }],
      ]),
    );

    const output = { id: 'ext-1', deleted: true } as any;

    await service.reconcile(userIntegration, '1.0.0', [output]);

    expect(contentService.softDeleteOne).toHaveBeenCalledWith(
      'content-existing',
    );
    expect(openSearchContentService.deleteOne).toHaveBeenCalledWith(
      'content-existing',
    );
    expect(embeddingIndexerService.deleteOne).toHaveBeenCalledWith({
      id: 'content-existing',
      userIntegrationId: 'ui-1',
    });
    expect(contentService.createOne).not.toHaveBeenCalled();
    expect(contentService.updateOne).not.toHaveBeenCalled();
  });

  it('no-ops a delete for an externalId with no existing row', async () => {
    const output = { id: 'ext-missing', deleted: true } as any;

    await expect(
      service.reconcile(userIntegration, '1.0.0', [output]),
    ).resolves.toEqual({ savedCount: 0 });

    expect(contentService.softDeleteOne).not.toHaveBeenCalled();
    expect(openSearchContentService.deleteOne).not.toHaveBeenCalled();
    expect(embeddingIndexerService.deleteOne).not.toHaveBeenCalled();
  });

  it('skips a create that loses a concurrent duplicate-key race without throwing', async () => {
    (contentService.createOne as jest.Mock).mockRejectedValue(
      new UserIntegrationContentDuplicateError('ui-1', 'ext-1'),
    );

    const output = {
      id: 'ext-1',
      content: { title: 't', body: 'b', source: 's', metadata: {} },
      searchableText: 'b',
    } as any;

    await expect(
      service.reconcile(userIntegration, '1.0.0', [output]),
    ).resolves.toEqual({ savedCount: 0 });
  });
});
