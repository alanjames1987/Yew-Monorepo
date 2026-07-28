import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';
import { CredentialService } from '../../common/credential/credential.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { UserIntegrationSyncStatus } from '../../v1/user-integration/entities/user-integration.entity';

import { PollingProducer } from './polling.producer';
import { PollingService } from './polling.service';
import { PollingProcessor } from './polling.processor';

// Mock the INTEGRATIONS_ENABLED constant
jest.mock('../../common/config/secrets', () => ({
  INTEGRATIONS_ENABLED: true,
}));

describe('PollingProcessor', () => {
  let processor: PollingProcessor;
  let userIntegrationService: UserIntegrationService;
  let pollingService: PollingService;
  let logger: CustomLoggerService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PollingProcessor,
        {
          provide: CustomLoggerService,
          useValue: {
            logWithContext: jest.fn(),
            errorWithContext: jest.fn(),
          },
        },
        {
          provide: ContextService,
          useValue: {
            getLoggingContext: jest.fn().mockReturnValue({}),
          },
        },
        {
          provide: IntegrationLoaderService,
          useValue: {
            getInstance: jest.fn(),
            get: jest.fn().mockReturnValue({
              manifest: { version: '1.0.0' },
            }),
          },
        },
        {
          provide: CredentialService,
          useValue: {},
        },
        {
          provide: PollingProducer,
          useValue: {
            enqueueFollowUpTasks: jest.fn(),
            enqueueRetryTask: jest.fn(),
          },
        },
        {
          provide: PollingService,
          useValue: {
            saveOutput: jest.fn(),
            updateLastSyncAt: jest.fn(),
          },
        },
        {
          provide: UserIntegrationContentService,
          useValue: {
            readMany: jest.fn(),
            readLatestByExternalIds: jest.fn().mockResolvedValue(new Map()),
          },
        },
        {
          provide: UserIntegrationService,
          useValue: {
            updateOne: jest.fn(),
          },
        },
      ],
    }).compile();

    processor = module.get<PollingProcessor>(PollingProcessor);
    userIntegrationService = module.get<UserIntegrationService>(
      UserIntegrationService,
    );
    pollingService = module.get<PollingService>(PollingService);
    logger = module.get<CustomLoggerService>(CustomLoggerService);
  });

  describe('isReauthRequiredError', () => {
    it('should detect invalid_grant error in message', () => {
      const error = new Error('invalid_grant: token expired');
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('should detect Token has been expired or revoked in message', () => {
      const error = new Error('Token has been expired or revoked');
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('should detect 401 error code', () => {
      const error: any = {
        code: 401,
        message: 'Unauthorized',
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('should detect 401 status in response', () => {
      const error: any = {
        message: 'Request failed',
        response: {
          status: 401,
        },
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('should detect invalid_grant in response data', () => {
      const error: any = {
        message: 'OAuth error',
        response: {
          data: {
            error: 'invalid_grant',
          },
        },
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('should return false for retryable non-auth errors', () => {
      const error = new Error('Network timeout');
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(false);
    });

    it('should return false for 404 errors', () => {
      const error: any = {
        code: 404,
        message: 'Not found',
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(false);
    });

    it('should return false for 500 errors', () => {
      const error: any = {
        response: {
          status: 500,
        },
        message: 'Internal server error',
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(false);
    });
  });

  describe('handleTask - reauth error handling', () => {
    it('should update syncStatus to REAUTH_REQUIRED on auth error', async () => {
      const mockJob: Partial<Job> = {
        id: 'test-job-id',
        data: {
          userIntegrationId: 'integration-123',
          userId: 'user-456',
          integrationDomain: 'gmail',
          credentials: {},
          task: { type: 'start', payload: {} },
        },
      };

      const authError = new Error('invalid_grant: refresh token expired');

      // Mock the loader to throw an auth error
      const integrationLoaderService = processor[
        'integrationLoaderService'
      ] as any;
      integrationLoaderService.getInstance = jest
        .fn()
        .mockImplementation(() => {
          return {
            initialize: jest.fn().mockResolvedValue(undefined),
            runTask: jest.fn().mockRejectedValue(authError),
          };
        });

      // Mock updateOne
      jest.spyOn(userIntegrationService, 'updateOne').mockResolvedValue({
        id: 'integration-123',
        syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED,
      } as any);

      // Execute and expect it to throw
      await expect(processor.handleTask(mockJob as Job)).rejects.toThrow();

      // Verify that updateOne was called with REAUTH_REQUIRED
      expect(userIntegrationService.updateOne).toHaveBeenCalledWith({
        id: 'integration-123',
        syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED,
      });

      // Verify logging
      expect(logger.logWithContext).toHaveBeenCalledWith(
        'Integration requires re-authentication, updating status',
        expect.objectContaining({
          integrationId: 'integration-123',
        }),
      );
    });

    it('should schedule retry for retryable non-auth errors and not update syncStatus', async () => {
      const mockJob: Partial<Job> = {
        id: 'test-job-id',
        data: {
          userIntegrationId: 'integration-123',
          userId: 'user-456',
          integrationDomain: 'gmail',
          credentials: {},
          task: { type: 'start', payload: {} },
        },
      };

      const networkError = new Error('Network timeout');

      // Mock the loader to throw a non-auth error
      const integrationLoaderService = processor[
        'integrationLoaderService'
      ] as any;
      integrationLoaderService.getInstance = jest
        .fn()
        .mockImplementation(() => {
          return {
            initialize: jest.fn().mockResolvedValue(undefined),
            runTask: jest.fn().mockRejectedValue(networkError),
          };
        });

      jest.spyOn(userIntegrationService, 'updateOne');

      const producer = processor['pollingProducer'] as any;
      producer.enqueueRetryTask = jest.fn().mockResolvedValue(undefined);

      // Execute and expect retry scheduling instead of throw
      const result = await processor.handleTask(mockJob as Job);

      expect(result).toEqual(
        expect.objectContaining({
          retryScheduled: true,
        }),
      );
      expect(producer.enqueueRetryTask).toHaveBeenCalled();

      // Verify that updateOne was NOT called
      expect(userIntegrationService.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('handleTask - lastSyncAt update on success', () => {
    const buildJob = (): Partial<Job> => ({
      id: 'test-job-id',
      data: {
        userIntegrationId: 'integration-123',
        userId: 'user-456',
        integrationDomain: 'crawler',
        credentials: { seedUrl: 'https://example.com' },
        task: { type: 'start', payload: {} },
        pollIntervalMinutes: 5,
      },
    });

    const mockRunTask = (result: { output: unknown[]; tasks: unknown[] }) => {
      const integrationLoaderService = processor[
        'integrationLoaderService'
      ] as any;
      integrationLoaderService.getInstance = jest
        .fn()
        .mockImplementation(() => ({
          initialize: jest.fn().mockResolvedValue(undefined),
          shutdown: jest.fn().mockResolvedValue(undefined),
          runTask: jest.fn().mockResolvedValue(result),
        }));
    };

    it('updates lastSyncAt when a terminal task finds no new output', async () => {
      mockRunTask({ output: [], tasks: [] });

      await processor.handleTask(buildJob() as Job);

      expect(pollingService.updateLastSyncAt).toHaveBeenCalledWith(
        'integration-123',
        5,
      );
    });

    it('does not update lastSyncAt when the chain still has follow-up tasks queued', async () => {
      mockRunTask({ output: [], tasks: [{ type: 'crawlPage', payload: {} }] });

      await processor.handleTask(buildJob() as Job);

      expect(pollingService.updateLastSyncAt).not.toHaveBeenCalled();
    });

    it('updates lastSyncAt when output was produced even if more tasks are queued', async () => {
      mockRunTask({
        output: [{ id: '1', content: {}, searchableText: '' }],
        tasks: [{ type: 'crawlPage', payload: {} }],
      });

      await processor.handleTask(buildJob() as Job);

      expect(pollingService.updateLastSyncAt).toHaveBeenCalledWith(
        'integration-123',
        5,
      );
    });
  });
});
