/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines `PollingProcessor`, where the actual work happens. Its
 * `handleTask(job)` method is the single handler Bull calls for every job on
 * the `task-runner` queue. It asks `IntegrationLoaderService` to load and
 * construct the right integration plugin for the job's `integrationDomain`,
 * runs the task by calling that plugin's own `runTask(task)` method, and
 * then acts on whatever that call returns - an object with an `output`
 * array and an optional `tasks` array. Any `output` gets handed to
 * `PollingService.saveOutput(...)`; any follow-up `tasks` get handed to
 * `PollingProducer.enqueueFollowUpTasks(...)`; and if the sync is actually
 * done, `PollingProcessor` calls `PollingService.updateLastSyncAt(...)` to
 * mark the integration caught up. When the plugin's `runTask` call throws
 * instead, `PollingProcessor` has to work out what kind of failure it is -
 * worth an automatic retry via `PollingProducer.enqueueRetryTask(...)`,
 * a sign the connection needs reauthorization
 * (`UserIntegrationService.updateOne({ syncStatus: REAUTH_REQUIRED })`), or
 * a genuine failure that gets thrown as a `TaskExecutionFailedError`. No
 * matter how a task ends, `PollingProcessor` always calls the plugin's own
 * `shutdown()` method afterward so nothing it opened (like an FTP
 * connection) gets left open.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. handleTask(job: Job) - @Process({ name: 'run-integration-task', concurrency: TASK_RUNNER_CONCURRENCY })
 *    job.data is the exact jobData object PollingProducer built (see that
 *    file's createInitialPollTask/enqueueFollowUpTasks/enqueueRetryTask).
 *    Destructures: { userIntegrationId, integrationDomain, credentials,
 *    config, syncState, task, pollIntervalMinutes } = job.data.
 *
 * 2. Early return null if !INTEGRATIONS_ENABLED (secrets.ts) - lets the app
 *    run with polling fully disabled, e.g. local dev.
 *
 * 3. Load and initialize the integration plugin:
 *    - contentLookup = new UserIntegrationContentLookup(userIntegrationContentService, userIntegrationId)
 *      (see content-lookup.ts) - supplies the exists/readStates callbacks the
 *      plugin needs to know what it's already saved.
 *    - integrationInputCredentials = { ...credentials, __config: config,
 *      __syncState: syncState } - syncState is the job's snapshot of
 *      user_integration.sync_state, taken when the chain's start task was
 *      enqueued.
 *    - integration = integrationLoaderService.getInstance(integrationDomain,
 *      integrationInputCredentials, contentLookup.exists, credentialService,
 *      userIntegrationId, logger, contentLookup.readStates,
 *      contentLookup.knownExternalIdsByPrefix) -> the
 *      instantiated plugin, or undefined. undefined here is turned into a
 *      thrown IntegrationNotFoundError (getInstance() itself only warns +
 *      returns undefined, it doesn't throw - that contract exists for its
 *      OTHER caller, the OAuth callback, which wants a soft failure).
 *    - `integration` is declared OUTSIDE the try block specifically so the
 *      finally block (#7) can always reach it to call shutdown().
 *    - integrationVersion = integrationLoaderService.get(integrationDomain)
 *      ?.manifest.version ?? 'unknown' - stamped onto every saved content row.
 *    - await integration.initialize()
 *
 * 4. Run the task and persist its output:
 *    - result = await integration.runTask(task) -> { output: BaseTaskOutput[],
 *      tasks?: BaseTask[] }
 *    - if result.output.length > 0: await pollingService.saveOutput(
 *      userIntegrationId, integrationVersion, result.output) - see
 *      polling.service.ts for the full shape saveOutput expects/does.
 *    - if result.syncState: await pollingService.updateSyncState(
 *      userIntegrationId, result.syncState) - deliberately after saveOutput,
 *      so state like a sync token only moves forward once the content it
 *      covers is saved.
 *    - if result.tasks?.length > 0: await pollingProducer.enqueueFollowUpTasks(
 *      job.data, result.tasks)
 *    - isTerminalTask = !result.tasks || result.tasks.length === 0. If
 *      result.output.length > 0 OR isTerminalTask: await
 *      pollingService.updateLastSyncAt(userIntegrationId, pollIntervalMinutes)
 *      - marks the integration "caught up" so it stops showing as due. Not
 *      gated on output alone, because a fully-synced integration with
 *      nothing new to report would otherwise never get marked synced.
 *    - Returns { outputCount, followUpTaskCount } (Bull records this as the
 *      job's result, not read by any of our own code).
 *
 * 5. catch (error) - error classification, in order:
 *    a. retryDelayMs = getRetryDelayMs(job.data, error) -> number | null (see
 *       #9). If not null: pollingProducer.enqueueRetryTask(job.data,
 *       retryDelayMs, getRetryReason(error)), then RETURN (not throw) {
 *       outputCount: 0, followUpTaskCount: 0, retryScheduled: true,
 *       retryDelayMs } - Bull sees this job as succeeded; the retry is a
 *       brand new job.
 *    b. isReauthRequiredError(error) -> boolean (see #8). If true:
 *       userIntegrationService.updateOne({ id: userIntegrationId, syncStatus:
 *       UserIntegrationSyncStatus.REAUTH_REQUIRED }) - wrapped in its own
 *       try/catch so a failure here doesn't swallow the original error.
 *    c. Always logs pollingLogs.taskProcessingFailed, then throws
 *       TaskExecutionFailedError(task.type, userIntegrationId, error) - this
 *       IS a Bull-level failure (triggers the 'failed' event PollingProducer
 *       listens for).
 *
 * 6. finally - if `integration` was ever assigned, await integration.shutdown(),
 *    itself wrapped in try/catch (logs pollingLogs.integrationShutdownFailed
 *    on failure, never throws out of finally). Runs on every path - success,
 *    retry, or throw - since getInstance() builds a fresh instance per job
 *    and stateful integrations (e.g. FTP) would otherwise leak a connection
 *    per job.
 *
 * 7. isReauthRequiredError(error: any): boolean (private)
 *    True if error.message includes 'invalid_grant' or 'Token has been
 *    expired or revoked', OR error.response?.data?.error === 'invalid_grant',
 *    OR error.code === 401, OR error.response?.status === 401.
 *
 * 8. getRetryDelayMs(jobData: any, error: any): number | null (private)
 *    null if !isRetryableError(error) (#11) or jobData.retryCount >= 5
 *    (maxRetries). Otherwise: exponentialMs = min(60000, 2^retryCount * 1000),
 *    + up to 500ms jitter, then raised to at least getRetryAfterMs(error) (#10)
 *    if the error carried a Retry-After header.
 *
 * 9. getRetryReason(error: any): string (private)
 *    error.message ?? error.code ?? error.response?.status?.toString() ??
 *    'retryable error' - purely for logging.
 *
 * 10. getRetryAfterMs(error: any): number | null (private)
 *     Reads error.response?.headers?.['retry-after'], parses as a number of
 *     seconds (-> ms) or an HTTP date (-> ms until then). null if absent/
 *     unparseable.
 *
 * 11. isRetryableError(error: any): boolean (private)
 *     True for error.retryable === true (set by an integration, e.g. the
 *     crawler after a proxy-rotating status), HTTP 429/503/504, network error codes
 *     (ETIMEDOUT/ECONNRESET/ENOTFOUND/EAI_AGAIN), or a message containing
 *     'timeout' / 'connection reset' / 'temporary failure'.
 */

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import {
  INTEGRATIONS_ENABLED,
  WORKER_INTEGRATIONS,
} from '../../common/config/secrets';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';

import {
  retryJob,
  TaskRunnerJob,
  TaskRunnerService,
  WORKER_LABEL_VALUE,
  workerLabelFor,
} from './task-runner.service';
import type { BaseIntegration } from '../_base/main';
import type { PollingJobData } from './polling-job';
import { BackendClient } from './backend-client';
import { ResultSubmitter } from './result-submitter';
import { pollingLogs } from './polling.log';
import {
  TaskExecutionFailedError,
  IntegrationNotFoundError,
} from './polling.error';

@Injectable()
export class PollingProcessor implements OnModuleInit {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly integrationLoaderService: IntegrationLoaderService,
    // The worker's only route to backend data (Epic Ur41rC5J, Phase 3 step
    // 4): no backend services or repositories are injected here any more.
    private readonly backendClient: BackendClient,
    private readonly taskRunner: TaskRunnerService,
    private readonly resultSubmitter: ResultSubmitter,
  ) {}

  // Registers this as the task-runner worker's handler. Concurrency is the
  // worker's slot count (TASK_RUNNER_CONCURRENCY, see TaskRunnerService) -
  // kept low by default because image-subtitle OCR (Jellyfin) is CPU-bound.
  //
  // Phase 5: the worker also advertises a label per integration it may run
  // (see allowedDomains), and tasks require their domain's label.
  onModuleInit(): void {
    this.taskRunner.process((job) => this.handleTask(job), {
      labels: () =>
        Object.fromEntries(
          this.allowedDomains().map((domain) => [
            workerLabelFor(domain),
            WORKER_LABEL_VALUE,
          ]),
        ),
    });
  }

  private allowedDomainList?: string[];

  /**
   * Integration domains this worker may run (Epic Ur41rC5J, Phase 5): every
   * loaded integration, narrowed to WORKER_INTEGRATIONS when that's set (a
   * remote worker that can't reach LAN-only services). Read once integrations
   * have loaded.
   */
  allowedDomains(): string[] {
    if (!this.allowedDomainList) {
      const loaded = Object.keys(this.integrationLoaderService.getAll());
      const allowed = WORKER_INTEGRATIONS.length
        ? loaded.filter((domain) => WORKER_INTEGRATIONS.includes(domain))
        : loaded;
      if (loaded.length === 0) {
        return allowed; // not loaded yet - don't cache an empty list
      }
      this.allowedDomainList = allowed;
    }
    return this.allowedDomainList;
  }

  async handleTask(job: TaskRunnerJob) {
    const {
      userIntegrationId,
      userId,
      integrationDomain,
      credentials,
      config,
      syncState,
      task,
      pollIntervalMinutes,
      forceRefetch,
    } = job.data;

    // Early return if integrations are disabled (useful for development)
    if (!INTEGRATIONS_ENABLED) {
      return null;
    }

    const context = {
      module: 'PollingProcessor',
      method: 'handleTask',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: userIntegrationId,
      taskType: task.type,
      jobId: job.id,
    };

    // Phase 5 affinity guard. Tasks normally only reach workers labelled for
    // their integration, but Hatchet's delay() (used for retries) drops the
    // required label, and tasks queued before labels existed have none. A
    // worker that may not run this integration hands the task back to the
    // queue - now labelled, so it goes to a worker that can - instead of
    // running it (e.g. Jellyfin on a remote worker that can't reach the LAN).
    if (
      integrationDomain &&
      !this.allowedDomains().includes(integrationDomain)
    ) {
      await this.taskRunner.add(job.data, {
        priority: Number(job.data?.currentPriority || 5),
      });
      this.logger.warnWithContext(
        `Task ${task.type} for ${integrationDomain} re-routed: this worker doesn't run ${integrationDomain} (runs: ${this.allowedDomains().join(', ') || 'nothing'})`,
        { ...context, integrationDomain },
      );
      return { outputCount: 0, followUpTaskCount: 0, rerouted: true };
    }

    this.logger.logWithContext(
      pollingLogs.taskProcessingStarting.replace({
        taskType: task.type,
        userIntegrationId: userIntegrationId,
      }),
      context,
    );

    // Hoisted so the finally block below can always shut it down -
    // integrations that hold a stateful connection (e.g. FTP) otherwise
    // leak that connection on every single task run, since getInstance()
    // creates a brand-new instance per job.
    let integration: BaseIntegration | undefined;

    try {
      // Load and instantiate the integration plugin
      this.logger.logWithContext(
        pollingLogs.integrationInitializeStarting.replace({
          userIntegrationId: userIntegrationId,
        }),
        context,
      );

      // Content lookups go through the internal worker API (BackendClient)
      // rather than backend services in-process (Epic Ur41rC5J, Phase 3
      // step 4) - same function shapes, so integrations don't change.
      const contentLookup =
        this.backendClient.contentLookupFor(userIntegrationId);

      // Resolve the per-user, per-integration-type config (Trello X3rgINAD)
      // fresh on every task via the black-box service accessor - NOT snapshotted
      // into jobData - so edits take effect immediately and a cache can later be
      // added inside the service without touching this call site. Merged into
      // the plugin's input bag as a reserved `__`-prefixed key, exactly like
      // `__config`/`__syncState`.
      const integrationConfig = await this.backendClient.getIntegrationConfig(
        userId,
        integrationDomain,
      );

      const integrationInputCredentials = {
        ...(credentials || {}),
        __config: config || {},
        __syncState: syncState || {},
        __integrationConfig: integrationConfig || {},
        // Reserved, run-scoped flag for a user-triggered force re-sync. When
        // set, the plugin bypasses its own "already have this" skip logic and
        // re-pulls from source (see BaseIntegration.forceRefetch). Threaded
        // through job.data (set by createForcedPollTask, propagated to every
        // follow-up task by the `...jobData` spread in enqueueFollowUpTasks),
        // so the WHOLE forced chain re-pulls, not just the first task.
        __forceRefetch: forceRefetch || false,
      };

      // IntegrationLoaderService.getInstance() deliberately returns undefined
      // (+ logs its own warning) rather than throwing - that's the right
      // contract for its other caller (the OAuth callback, which wants a
      // friendly API error response, not an exception). Here we want the
      // opposite: a thrown error so it lands in the catch block below and
      // goes through the normal retry/reauth handling.
      integration = this.integrationLoaderService.getInstance(
        integrationDomain,
        integrationInputCredentials,
        contentLookup.exists,
        this.backendClient.credentialService,
        userIntegrationId,
        this.logger,
        contentLookup.readStates,
        contentLookup.knownExternalIdsByPrefix,
      );

      if (!integration) {
        this.logger.errorWithContext(
          pollingLogs.integrationNotFound.replace({
            domain: integrationDomain,
          }),
          '',
          context,
        );
        throw new IntegrationNotFoundError(integrationDomain);
      }

      // Version of the integration that will produce this task's output -
      // stored on each content row so a future migration can target rows
      // by (domain, version) if that integration's output shape changes.
      const integrationVersion =
        this.integrationLoaderService.get(integrationDomain)?.manifest
          .version ?? 'unknown';

      // Initialize if needed
      await integration.initialize();

      this.logger.logWithContext(
        pollingLogs.integrationInitializeComplete,
        context,
      );

      // Run the task
      const result = await integration.runTask(task);

      this.logger.logWithContext(
        pollingLogs.taskProcessingComplete.replace({
          taskType: task.type,
          outputCount: result.output.length,
          taskCount: result.tasks?.length || 0,
        }),
        context,
      );

      // Hand the result to the backend through the result channel (Epic
      // Ur41rC5J, Phase 3). TaskResultService.applyResult saves the output,
      // then syncState, then enqueues follow-ups, then updates lastSyncAt -
      // the same steps, in the same order, this processor used to run inline.
      // Follow-ups are enqueued by the ingest, so a child task can never
      // start before its parent's result is applied.
      await this.resultSubmitter.submit({
        jobId: job.id,
        taskType: task.type,
        jobData: job.data,
        userIntegrationId,
        integrationVersion,
        pollIntervalMinutes,
        output: result.output,
        syncState: result.syncState ?? null,
        tasks: result.tasks ?? [],
      });

      return {
        outputCount: result.output.length,
        followUpTaskCount: result.tasks?.length || 0,
      };
    } catch (error) {
      const retryDelayMs = this.getRetryDelayMs(job.data, error);
      if (retryDelayMs !== null) {
        // Retry straight onto the task queue (no backend round-trip).
        await this.taskRunner.add(...retryJob(job.data, retryDelayMs));

        this.logger.logWithContext(
          `Retry scheduled for task ${task.type} on integration ${userIntegrationId} after ${retryDelayMs}ms`,
          {
            ...context,
            retryDelayMs,
            retryCount: Number(job.data?.retryCount || 0) + 1,
            reason: this.getRetryReason(error),
          },
        );

        return {
          outputCount: 0,
          followUpTaskCount: 0,
          retryScheduled: true,
          retryDelayMs,
        };
      }

      // Check if this is a reauth-required error
      const isReauthError = this.isReauthRequiredError(error);

      if (isReauthError) {
        this.logger.logWithContext(
          'Integration requires re-authentication, updating status',
          {
            ...context,
            error: error instanceof Error ? error.message : String(error),
          },
        );

        try {
          // Update syncStatus to REAUTH_REQUIRED
          await this.backendClient.setSyncStatus(
            userIntegrationId,
            'reauth_required',
          );

          this.logger.logWithContext(
            'Successfully marked integration as requiring re-authentication',
            context,
          );
        } catch (updateError) {
          // Log but don't fail - the error will be thrown below anyway
          this.logger.errorWithContext(
            'Failed to update integration status to REAUTH_REQUIRED',
            updateError instanceof Error
              ? updateError.stack || ''
              : String(updateError),
            context,
          );
        }
      } else {
        // A genuine, non-retryable, non-auth failure. Record it as ERROR so
        // the integration's sync health is visible instead of silently
        // staying 'active' while every poll fails. readManyPolling still
        // polls ERROR integrations, so a later successful sync self-clears it
        // back to ACTIVE (updateLastSyncAt) - this is a visible-but-transient
        // flag, not a stop. Its own try/catch so a failed update doesn't
        // swallow the original error thrown below.
        try {
          await this.backendClient.setSyncStatus(userIntegrationId, 'error');
        } catch (updateError) {
          this.logger.errorWithContext(
            'Failed to update integration syncStatus to ERROR',
            updateError instanceof Error
              ? updateError.stack || ''
              : String(updateError),
            context,
          );
        }
      }

      this.logger.errorWithContext(
        pollingLogs.taskProcessingFailed.replace({
          taskType: task.type,
          userIntegrationId: userIntegrationId,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );

      throw new TaskExecutionFailedError(
        task.type,
        userIntegrationId,
        error as Error,
      );
    } finally {
      // Always release whatever the integration opened in initialize()
      // (e.g. FTP's connection) - independent instance per job means this
      // runs for every task, success or failure.
      if (integration) {
        try {
          await integration.shutdown();
        } catch (shutdownError) {
          this.logger.errorWithContext(
            pollingLogs.integrationShutdownFailed.replace({
              userIntegrationId: userIntegrationId,
              error:
                shutdownError instanceof Error
                  ? shutdownError.message
                  : String(shutdownError),
            }),
            shutdownError instanceof Error
              ? shutdownError.stack || ''
              : String(shutdownError),
            context,
          );
        }
      }
    }
  }

  /**
   * Check if an error indicates that the integration requires re-authentication
   */
  private isReauthRequiredError(thrown: unknown): boolean {
    const error = asTaskError(thrown);
    return Boolean(
      error.message?.includes('invalid_grant') ||
      error.message?.includes('Token has been expired or revoked') ||
      error.response?.data?.error === 'invalid_grant' ||
      error.code === 401 ||
      error.response?.status === 401,
    );
  }

  private getRetryDelayMs(
    jobData: PollingJobData,
    error: unknown,
  ): number | null {
    if (!this.isRetryableError(error)) {
      return null;
    }

    const retryCount = Number(jobData?.retryCount || 0);
    const maxRetries = 5;
    if (retryCount >= maxRetries) {
      return null;
    }

    const retryAfterMs = this.getRetryAfterMs(error);
    const exponentialMs = Math.min(60000, Math.pow(2, retryCount) * 1000);
    const jitterMs = Math.floor(Math.random() * 500);
    const computedDelay = exponentialMs + jitterMs;

    if (retryAfterMs === null) {
      return computedDelay;
    }

    return Math.max(computedDelay, retryAfterMs);
  }

  private getRetryReason(thrown: unknown): string {
    const error = asTaskError(thrown);
    return String(
      error?.message ||
        error?.code ||
        error?.response?.status?.toString() ||
        'retryable error',
    );
  }

  private getRetryAfterMs(thrown: unknown): number | null {
    const raw = asTaskError(thrown).response?.headers?.['retry-after'];
    if (!raw) {
      return null;
    }

    const asNumber = Number(raw);
    if (!Number.isNaN(asNumber)) {
      return Math.max(0, asNumber * 1000);
    }

    const asDate = new Date(String(raw));
    if (Number.isNaN(asDate.getTime())) {
      return null;
    }

    return Math.max(0, asDate.getTime() - Date.now());
  }

  private isRetryableError(thrown: unknown): boolean {
    const error = asTaskError(thrown);
    const status = Number(error?.response?.status || error?.status || 0);
    const code = String(error?.code || '').toUpperCase();
    const message = String(error?.message || '').toLowerCase();

    // An integration can mark its own error as worth retrying (e.g. the
    // crawler after rotating its proxy identity on a configured status).
    if (error?.retryable === true) {
      return true;
    }

    if ([429, 503, 504].includes(status)) {
      return true;
    }

    if (
      code.includes('ETIMEDOUT') ||
      code.includes('ECONNRESET') ||
      code.includes('ENOTFOUND') ||
      code.includes('EAI_AGAIN')
    ) {
      return true;
    }

    return (
      message.includes('timeout') ||
      message.includes('connection reset') ||
      message.includes('temporary failure')
    );
  }
}

/**
 * The parts of a thrown error the retry and re-auth checks read. Integrations
 * throw plain Errors and HTTP-client errors (axios, googleapis), which carry
 * `code`, `status` or `response`; an integration can also set `retryable`.
 */
interface TaskError {
  message?: string;
  code?: string | number;
  status?: number;
  retryable?: boolean;
  response?: {
    status?: number;
    data?: { error?: unknown };
    headers?: Record<string, unknown>;
  };
}

function asTaskError(error: unknown): TaskError {
  if (error && typeof error === 'object') {
    return error as TaskError;
  }
  return { message: String(error) };
}
