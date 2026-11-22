/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file tests `PollingProcessor.handleTask` (and its private error-
 * classification helpers) against a NestJS `TestingModule` where every
 * constructor dependency - `IntegrationLoaderService`, `PollingProducer`,
 * `PollingService`, `UserIntegrationContentService`, `UserIntegrationService`
 * - is replaced with a `jest.fn()` mock, and the integration plugin itself
 * is a hand-built fake object standing in for whatever
 * `IntegrationLoaderService.getInstance()` would normally return. It checks
 * that a failed auth token gets flagged for reauthorization via
 * `UserIntegrationService.updateOne`, that a temporary failure gets
 * scheduled for retry via `PollingProducer.enqueueRetryTask` instead of
 * throwing, and that `PollingService.updateLastSyncAt` only gets called
 * once a task chain is actually done, not while there's still follow-up
 * work queued behind it.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. jest.mock('../../common/config/secrets', ...) - forces INTEGRATIONS_ENABLED
 *    to true for every test in this file (handleTask's first line is an
 *    early-return if it's false).
 *
 * 2. beforeEach - builds a fresh TestingModule with PollingProcessor as the
 *    real class under test, and mock providers for every constructor
 *    dependency (CustomLoggerService, ContextService, IntegrationLoaderService,
 *    CredentialService, PollingProducer, PollingService,
 *    UserIntegrationContentService, UserIntegrationService). Only the
 *    methods each test actually needs are given jest.fn() implementations.
 *
 * 3. describe('isReauthRequiredError') - calls the private method directly
 *    via processor['isReauthRequiredError'](error) (bracket access bypasses
 *    TypeScript's private modifier at the type level; it's still a real
 *    private method at runtime). Covers: invalid_grant in message, "Token
 *    has been expired or revoked" in message, code 401, response.status 401,
 *    response.data.error === 'invalid_grant', and three false cases (network
 *    timeout, 404, 500).
 *
 * 4. describe('handleTask - reauth error handling')
 *    - 'updates syncStatus to REAUTH_REQUIRED on auth error': mocks
 *      getInstance() to return a fake integration whose runTask() rejects
 *      with an invalid_grant Error. Asserts handleTask(...) rejects (the
 *      TaskExecutionFailedError rethrow), AND that
 *      userIntegrationService.updateOne was called with { id:
 *      'integration-123', syncStatus: REAUTH_REQUIRED }, AND that the
 *      "requires re-authentication" log line fired.
 *    - 'should schedule retry for retryable non-auth errors and not update
 *      syncStatus': same setup but runTask() rejects with a plain "Network
 *      timeout" Error. Asserts handleTask(...) resolves (not rejects) with
 *      { retryScheduled: true, ... }, pollingProducer.enqueueRetryTask was
 *      called, and updateOne was NOT called.
 *
 * 5. describe('handleTask - lastSyncAt update on success')
 *    - buildJob(): any - shared fixture, job.data = {
 *      userIntegrationId: 'integration-123', userId: 'user-456',
 *      integrationDomain: 'crawler', credentials: { seedUrl: '...' }, task:
 *      { type: 'start', payload: {} }, pollIntervalMinutes: 5 }.
 *    - mockRunTask(result: { output: unknown[]; tasks: unknown[] }) - wires
 *      getInstance() to return a fake integration whose initialize/shutdown
 *      resolve immediately and whose runTask() resolves with the given
 *      result.
 *    - Three cases, each asserting whether pollingService.updateLastSyncAt
 *      was called:
 *        a. { output: [], tasks: [] } (terminal, no output) -> called.
 *        b. { output: [], tasks: [{ type: 'crawlPage', ... }] } (more work
 *           queued, no output yet) -> NOT called.
 *        c. { output: [{ id: '1', ... }], tasks: [{ type: 'crawlPage', ... }] }
 *           (output produced even though more tasks remain) -> called.
 *      This is the exact truth table PollingProcessor.handleTask's
 *      isTerminalTask logic implements - see that file's step 4.
 *
 * 6. describe('handleTask - syncState')
 *    - The job's syncState reaches the integration as
 *      credentials.__syncState (and defaults to {} when absent), alongside
 *      __config.
 *    - A result carrying syncState is passed to
 *      pollingService.updateSyncState, and only after saveOutput - the
 *      ordering that keeps a sync token from moving past unsaved content.
 *    - A result with no syncState never calls updateSyncState.
 */

import { Test, TestingModule } from '@nestjs/testing';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';
import { CredentialService } from '../../common/credential/credential.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { UserIntegrationSyncStatus } from '../../v1/user-integration/entities/user-integration.entity';
import { IntegrationConfigService } from '../../v1/integration-config/integration-config.service';

import { PollingProducer } from './polling.producer';
import { PollingService } from './polling.service';
import { PollingProcessor } from './polling.processor';
import { TaskRunnerService } from './task-runner.service';
import { ResultSubmitter } from './result-submitter';
import { TaskResultService } from './task-result.service';
import { BackendClient } from './backend-client';
import { UserIntegrationContentLookup } from './content-lookup';

// Mock the INTEGRATIONS_ENABLED constant
// WORKER_INTEGRATIONS is a getter so a test can narrow this worker to a
// subset of integrations (Phase 5 affinity).
let mockWorkerIntegrations: string[] = [];
jest.mock('../../common/config/secrets', () => ({
  INTEGRATIONS_ENABLED: true,
  get WORKER_INTEGRATIONS() {
    return mockWorkerIntegrations;
  },
}));

describe('PollingProcessor', () => {
  let processor: PollingProcessor;
  let userIntegrationService: UserIntegrationService;
  let pollingService: PollingService;
  // Follow-ups are enqueued by the result ingest (TaskResultService), via
  // the same PollingProducer mock.
  let pollingProducerMock: any;
  let logger: CustomLoggerService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PollingProcessor,
        {
          provide: CustomLoggerService,
          useValue: {
            logWithContext: jest.fn(),
            warnWithContext: jest.fn(),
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
            // Phase 5: the worker may run every loaded integration.
            getAll: jest.fn().mockReturnValue({
              gmail: {},
              crawler: {},
              'google-calendar': {},
            }),
          },
        },
        {
          provide: CredentialService,
          useValue: {},
        },
        {
          provide: TaskRunnerService,
          useValue: {
            process: jest.fn(),
            add: jest.fn().mockResolvedValue({ id: 'retry-1' }),
          },
        },
        // Phase 3 step 4: the processor reaches backend data only through
        // BackendClient (the internal worker API). This stand-in delegates to
        // the same service mocks the assertions below check, so they still
        // verify the real behaviour.
        {
          provide: BackendClient,
          useFactory: (
            contentService: any,
            integrationConfigService: any,
            userIntegrationService: any,
            credentialService: any,
          ) => ({
            contentLookupFor: (userIntegrationId: string) => {
              const lookup = new UserIntegrationContentLookup(
                contentService,
                userIntegrationId,
              );
              return {
                exists: lookup.exists,
                readStates: lookup.readStates,
                knownExternalIdsByPrefix: lookup.knownExternalIdsByPrefix,
              };
            },
            getIntegrationConfig: (userId: string, domain: string) =>
              integrationConfigService.getCredentialsForInjection(
                userId,
                domain,
              ),
            setSyncStatus: (id: string, syncStatus: string) =>
              userIntegrationService.updateOne({ id, syncStatus }),
            credentialService,
          }),
          inject: [
            UserIntegrationContentService,
            IntegrationConfigService,
            UserIntegrationService,
            CredentialService,
          ],
        },
        // Phase 3: the processor hands results to the result channel. This
        // stand-in delivers each message straight into the REAL
        // TaskResultService (after a JSON round-trip, like the real queue),
        // so every assertion below about saving, syncState, follow-ups and
        // lastSyncAt still checks the real behaviour, unchanged.
        TaskResultService,
        {
          provide: ResultSubmitter,
          useFactory: (taskResultService: TaskResultService) => ({
            submit: async (message: any) => {
              await taskResultService.applyResult(
                JSON.parse(JSON.stringify(message)),
              );
              return 'queued';
            },
          }),
          inject: [TaskResultService],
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
            updateSyncState: jest.fn(),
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
        {
          // 9th constructor dependency, added when per-user integration
          // config was introduced (X3rgINAD). handleTask resolves it fresh
          // each run via getCredentialsForInjection and merges the result
          // into the plugin's __integrationConfig bag; an empty object is a
          // fine default for these tests.
          provide: IntegrationConfigService,
          useValue: {
            getCredentialsForInjection: jest.fn().mockResolvedValue({}),
          },
        },
      ],
    }).compile();

    processor = module.get<PollingProcessor>(PollingProcessor);
    userIntegrationService = module.get<UserIntegrationService>(
      UserIntegrationService,
    );
    pollingService = module.get<PollingService>(PollingService);
    pollingProducerMock = module.get(PollingProducer);
    logger = module.get<CustomLoggerService>(CustomLoggerService);
  });

  describe('isReauthRequiredError', () => {
    it('detects invalid_grant error in message', () => {
      const error = new Error('invalid_grant: token expired');
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('detects Token has been expired or revoked in message', () => {
      const error = new Error('Token has been expired or revoked');
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('detects 401 error code', () => {
      const error: any = {
        code: 401,
        message: 'Unauthorized',
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('detects 401 status in response', () => {
      const error: any = {
        message: 'Request failed',
        response: {
          status: 401,
        },
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(true);
    });

    it('detects invalid_grant in response data', () => {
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

    it('returns false for retryable non-auth errors', () => {
      const error = new Error('Network timeout');
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(false);
    });

    it('returns false for 404 errors', () => {
      const error: any = {
        code: 404,
        message: 'Not found',
      };
      const result = processor['isReauthRequiredError'](error);
      expect(result).toBe(false);
    });

    it('returns false for 500 errors', () => {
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
    it('updates syncStatus to REAUTH_REQUIRED on auth error', async () => {
      const mockJob: any = {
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
      await expect(processor.handleTask(mockJob as any)).rejects.toThrow();

      // Verify that updateOne was called with REAUTH_REQUIRED
      expect(userIntegrationService.updateOne).toHaveBeenCalledWith({
        id: 'integration-123',
        syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED,
      });

      // Verify logging
      expect(logger.logWithContext).toHaveBeenCalledWith(
        'Integration requires re-authentication, updating status',
        expect.objectContaining({
          userIntegrationId: 'integration-123',
        }),
      );
    });

    it('schedules retry for retryable non-auth errors and does not update syncStatus', async () => {
      const mockJob: any = {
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

      const taskRunner = processor['taskRunner'] as any;

      // Execute and expect retry scheduling instead of throw
      const result = await processor.handleTask(mockJob as any);

      expect(result).toEqual(
        expect.objectContaining({
          retryScheduled: true,
        }),
      );
      // Phase 3 step 4: the retry goes straight onto the task queue (same
      // retry job as PollingProducer.enqueueRetryTask - shared retryJob()).
      expect(taskRunner.add).toHaveBeenCalledWith(
        { ...mockJob.data, retryCount: 1 },
        { priority: 5, delayMs: expect.any(Number) },
      );

      // Verify that updateOne was NOT called
      expect(userIntegrationService.updateOne).not.toHaveBeenCalled();
    });

    // N7LUdqgv: the crawler marks its own error retryable after rotating
    // the proxy on a configured status (e.g. 403), which isn't in the
    // processor's built-in 429/503/504 list.
    it('schedules retry for an error the integration marked retryable', async () => {
      const mockJob: any = {
        id: 'test-job-id',
        data: {
          userIntegrationId: 'integration-123',
          userId: 'user-456',
          integrationDomain: 'crawler',
          credentials: {},
          task: { type: 'crawlPage', payload: {} },
        },
      };

      const blocked: any = new Error('Crawler got status 403');
      blocked.status = 403;
      blocked.retryable = true;

      const integrationLoaderService = processor[
        'integrationLoaderService'
      ] as any;
      integrationLoaderService.getInstance = jest
        .fn()
        .mockImplementation(() => ({
          initialize: jest.fn().mockResolvedValue(undefined),
          runTask: jest.fn().mockRejectedValue(blocked),
        }));

      const taskRunner = processor['taskRunner'] as any;
      const result = await processor.handleTask(mockJob as any);

      expect(result).toEqual(expect.objectContaining({ retryScheduled: true }));
      expect(taskRunner.add).toHaveBeenCalledWith(
        { ...mockJob.data, retryCount: 1 },
        { priority: 5, delayMs: expect.any(Number) },
      );
    });
  });

  describe('handleTask - lastSyncAt update on success', () => {
    const buildJob = (): any => ({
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

    // Queue contract (Epic Ur41rC5J, Phase 0): the job result the task
    // mirror records, and follow-ups handed to the producer with the
    // parent job's data.
    it('returns output/follow-up counts and hands follow-ups to the producer', async () => {
      const tasks = [
        { type: 'crawlPage', payload: { url: 'https://example.com/a' } },
        { type: 'crawlPage', payload: { url: 'https://example.com/b' } },
      ];
      mockRunTask({
        output: [{ id: '1', content: {}, searchableText: '' }],
        tasks,
      });
      const job = buildJob();
      const producer = pollingProducerMock;

      const result = await processor.handleTask(job as any);

      expect(result).toEqual({ outputCount: 1, followUpTaskCount: 2 });
      expect(producer.enqueueFollowUpTasks).toHaveBeenCalledWith(
        job.data,
        tasks,
      );
      expect(pollingService.saveOutput).toHaveBeenCalled();
    });

    it('returns zero counts and enqueues nothing for a terminal empty task', async () => {
      mockRunTask({ output: [], tasks: [] });
      const producer = pollingProducerMock;

      const result = await processor.handleTask(buildJob() as any);

      expect(result).toEqual({ outputCount: 0, followUpTaskCount: 0 });
      expect(producer.enqueueFollowUpTasks).not.toHaveBeenCalled();
    });

    it('updates lastSyncAt when a terminal task finds no new output', async () => {
      mockRunTask({ output: [], tasks: [] });

      await processor.handleTask(buildJob() as any);

      expect(pollingService.updateLastSyncAt).toHaveBeenCalledWith(
        'integration-123',
        5,
      );
    });

    it('does not update lastSyncAt when the chain still has follow-up tasks queued', async () => {
      mockRunTask({ output: [], tasks: [{ type: 'crawlPage', payload: {} }] });

      await processor.handleTask(buildJob() as any);

      expect(pollingService.updateLastSyncAt).not.toHaveBeenCalled();
    });

    it('updates lastSyncAt when output was produced even if more tasks are queued', async () => {
      mockRunTask({
        output: [{ id: '1', content: {}, searchableText: '' }],
        tasks: [{ type: 'crawlPage', payload: {} }],
      });

      await processor.handleTask(buildJob() as any);

      expect(pollingService.updateLastSyncAt).toHaveBeenCalledWith(
        'integration-123',
        5,
      );
    });
  });
  describe('handleTask - syncState', () => {
    const buildJob = (syncState?: Record<string, any>): any => ({
      id: 'test-job-id',
      data: {
        userIntegrationId: 'integration-123',
        userId: 'user-456',
        integrationDomain: 'google-calendar',
        credentials: { refreshToken: 'r' },
        config: { maxFutureDays: 30 },
        syncState,
        task: { type: 'start', payload: {} },
        pollIntervalMinutes: 5,
      },
    });

    const mockRunTask = (result: Record<string, unknown>) => {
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
      return integrationLoaderService;
    };

    it('passes the job syncState into the integration as __syncState', async () => {
      const integrationLoaderService = mockRunTask({ output: [], tasks: [] });

      await processor.handleTask(buildJob({ syncToken: 'tok-1' }) as any);

      expect(integrationLoaderService.getInstance.mock.calls[0][1]).toEqual({
        refreshToken: 'r',
        __config: { maxFutureDays: 30 },
        __syncState: { syncToken: 'tok-1' },
        // Also injected into the same bag: per-user integration config
        // (X3rgINAD, empty from the mocked getCredentialsForInjection) and
        // the run-scoped force re-sync flag (eIoT1kGG, false for a normal
        // poll).
        __integrationConfig: {},
        __forceRefetch: false,
      });
    });

    it('defaults __syncState to an empty object', async () => {
      const integrationLoaderService = mockRunTask({ output: [], tasks: [] });

      await processor.handleTask(buildJob() as any);

      expect(
        integrationLoaderService.getInstance.mock.calls[0][1].__syncState,
      ).toEqual({});
    });

    it('saves returned syncState after the output it covers', async () => {
      const order: string[] = [];
      (pollingService.saveOutput as jest.Mock).mockImplementation(async () => {
        order.push('saveOutput');
      });
      (pollingService.updateSyncState as jest.Mock).mockImplementation(
        async () => {
          order.push('updateSyncState');
        },
      );
      mockRunTask({
        output: [{ id: '1', content: {}, searchableText: '' }],
        tasks: [],
        syncState: { syncToken: 'tok-2' },
      });

      await processor.handleTask(buildJob() as any);

      expect(pollingService.updateSyncState).toHaveBeenCalledWith(
        'integration-123',
        { syncToken: 'tok-2' },
      );
      expect(order).toEqual(['saveOutput', 'updateSyncState']);
    });

    it('does not touch syncState when the result has none', async () => {
      mockRunTask({ output: [], tasks: [] });

      await processor.handleTask(buildJob() as any);

      expect(pollingService.updateSyncState).not.toHaveBeenCalled();
    });
  });

  // Phase 5 (Epic Ur41rC5J): worker affinity.
  describe('handleTask - worker affinity', () => {
    afterEach(() => {
      mockWorkerIntegrations = [];
    });

    it('re-routes a task for an integration this worker does not run', async () => {
      mockWorkerIntegrations = ['crawler'];
      const loader = processor['integrationLoaderService'] as any;
      const taskRunner = processor['taskRunner'] as any;
      const job: any = {
        id: 'job-jf',
        data: {
          userIntegrationId: 'ui-jf',
          userId: 'user-1',
          integrationDomain: 'gmail',
          credentials: {},
          currentPriority: 3,
          task: { type: 'start', payload: {} },
        },
      };

      const result = await processor.handleTask(job);

      expect(result).toEqual({
        outputCount: 0,
        followUpTaskCount: 0,
        rerouted: true,
      });
      expect(loader.getInstance).not.toHaveBeenCalled();
      expect(taskRunner.add).toHaveBeenCalledWith(job.data, { priority: 3 });
    });

    it('advertises a label for each integration it may run', () => {
      mockWorkerIntegrations = ['crawler', 'not-loaded'];
      const taskRunner = processor['taskRunner'] as any;
      processor['allowedDomainList'] = undefined;

      processor.onModuleInit();
      const { labels } = taskRunner.process.mock.calls.at(-1)[1];

      expect(labels()).toEqual({ 'run-crawler': 'yes' });
    });

    it('with WORKER_INTEGRATIONS unset, runs every loaded integration', () => {
      processor['allowedDomainList'] = undefined;
      expect(processor.allowedDomains().sort()).toEqual([
        'crawler',
        'gmail',
        'google-calendar',
      ]);
    });
  });
});
