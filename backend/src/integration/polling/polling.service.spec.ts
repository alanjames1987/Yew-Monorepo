import { Test, TestingModule } from '@nestjs/testing';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';

import { PollingService } from './polling.service';

describe('PollingService', () => {
  let service: PollingService;
  let contentService: UserIntegrationContentService;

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
          },
        },
        {
          provide: UserIntegrationContentService,
          useValue: {
            readMany: jest.fn().mockResolvedValue({ results: [] }),
            readLatestByExternalIds: jest.fn().mockResolvedValue(new Map()),
            createOne: jest.fn().mockResolvedValue({}),
          },
        },
      ],
    }).compile();

    service = module.get<PollingService>(PollingService);
    contentService = module.get<UserIntegrationContentService>(
      UserIntegrationContentService,
    );
  });

  it('persists non-200 outputs when they have a stable id', async () => {
    await service.saveOutput('ui-1', 'u-1', 'crawler', [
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
        externalId: 'https://example.com/error',
        searchableText: 'error page',
      }),
    );
  });

  it('skips outputs without id', async () => {
    await service.saveOutput('ui-1', 'u-1', 'crawler', [
      {
        code: 200,
        content: { ok: true },
        searchableText: 'ok',
      } as any,
    ]);

    expect(contentService.createOne).not.toHaveBeenCalled();
  });
});
