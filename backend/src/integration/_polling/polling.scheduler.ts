/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines `PollingScheduler`, the clock that kicks everything else
 * off. Its `checkForDuePolls()` method runs once a minute and asks
 * `UserIntegrationService` which integrations haven't synced recently
 * enough. For each one that's due, `PollingScheduler` calls
 * `PollingProducer.createInitialPollTask(integration)` to queue a `'start'`
 * task for it. `PollingScheduler` doesn't run the sync itself, and it
 * doesn't need to know what "syncing" actually involves for any given
 * integration - it only decides who's due and hands the job to
 * `PollingProducer`. A second method on the same class,
 * `cleanupFinishedJobs()`, runs every 10 minutes as a safety net, calling
 * `PollingProducer.cleanFinishedJobs(...)` to clear out finished jobs that
 * should have been removed already but weren't. See `PollingProcessor` for
 * what happens once a task is actually picked up off the queue.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. checkForDuePolls() - @Cron(EVERY_MINUTE)
 *    a. Bails immediately if INTEGRATIONS_ENABLED is false (secrets.ts).
 *    b. due = await userIntegrationService.readManyPolling()
 *       -> Promise<UserIntegration[]>. This query IS the scheduling rule:
 *       rows where lastSyncAt is NULL or older than their own
 *       pollIntervalMinutes. Deliberately not a pre-committed nextSyncAt
 *       timestamp - that could get bumped forward without a sync actually
 *       completing, silently hiding stuck integrations.
 *    c. For each UserIntegration in `due`:
 *       - Skip (log via pollingLogs.taskCreationSkippedNoCreds) if
 *         integration.credentials is missing/empty.
 *       - Otherwise await pollingProducer.createInitialPollTask(integration)
 *         - takes the full UserIntegration object, returns void (or logs +
 *           continues past the loop iteration on failure, never throws out
 *           of the loop).
 *    d. queueCounts = await pollingProducer.getQueueCounts() -> JobCounts
 *       (Bull's live counts: waiting/active/completed/failed/delayed), logged
 *       for visibility only.
 *    e. Whole method is wrapped in try/catch that logs and does NOT rethrow -
 *       a bad cycle must not stop the cron from running again next minute.
 *
 * 2. cleanupFinishedJobs() - @Cron(EVERY_10_MINUTES)
 *    Backstop for PollingProducer's reactive 'duplicated'-event self-heal
 *    (see that file). Calls
 *    pollingProducer.cleanFinishedJobs(5 * 60 * 1000, 'cron') ->
 *    Promise<{ completedRemoved: number; failedRemoved: number }>, on a 5
 *    minute grace period. Also INTEGRATIONS_ENABLED-gated and
 *    try/catch-without-rethrow, same reasoning as above.
 */

import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { INTEGRATIONS_ENABLED } from '../../common/config/secrets';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

import { PollingProducer } from './polling.producer';
import { pollingLogs } from './polling.log';

/**
 * The entire scheduling rule, once per minute:
 *
 *   1. Look at user_integration for rows that haven't completed a sync
 *      within their own pollIntervalMinutes (see
 *      UserIntegrationService.readManyPolling - lastSyncAt IS NULL or older
 *      than pollIntervalMinutes ago). This is the ONLY thing that decides
 *      "is this due?" - deliberately not a pre-committed future timestamp,
 *      which can get bumped forward regardless of whether a sync actually
 *      completed, silently hiding integrations that are permanently stuck.
 *   2. For each one, create its initial 'start' task. What "start" means is
 *      entirely up to that integration (crawler goes to its seed page,
 *      gmail starts at the most recent email, etc.) - the scheduler doesn't
 *      know or care.
 *   3. Re-queuing 'start' for an integration whose previous sync is still
 *      genuinely in progress is expected, not a bug: it stops showing up
 *      here the moment it actually finishes (lastSyncAt updates), not a
 *      moment before.
 */
@Injectable()
export class PollingScheduler {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly pollingProducer: PollingProducer,
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async checkForDuePolls(): Promise<void> {
    if (!INTEGRATIONS_ENABLED) {
      return;
    }

    const context = {
      module: 'PollingScheduler',
      method: 'checkForDuePolls',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(pollingLogs.cycleStarting, context);

    try {
      // get all the userIntegration records that need to be run
      // this query is what changes how the system pulls in new records
      const due = await this.userIntegrationService.readManyPolling();

      this.logger.logWithContext(
        pollingLogs.integrationsDueForSync.replace({ count: due.length }),
        context,
      );

      let queuedCount = 0;
      let skippedCount = 0;

      for (const integration of due) {
        const integrationContext = {
          ...context,
          integrationId: integration.id,
          domain: integration.integrationDomain,
        };

        // check if the integration has credentials
        // if not skip it and log it
        // this cannot happen in production
        // but can happen in dev when an OAuth integration is manually removed
        // and then added back in
        // since OAuth integrations cannot get new credentials from OAuth providers immediately
        if (
          !integration.credentials ||
          Object.keys(integration.credentials).length === 0
        ) {
          skippedCount++;
          this.logger.warnWithContext(
            pollingLogs.taskCreationSkippedNoCreds.replace({
              integrationId: integration.id,
            }),
            integrationContext,
          );
          continue;
        }

        try {
          await this.pollingProducer.createInitialPollTask(integration);
          queuedCount++;
        } catch (error) {
          skippedCount++;
          this.logger.errorWithContext(
            pollingLogs.taskCreationFailed.replace({
              integrationId: integration.id,
              domain: integration.integrationDomain,
              error: error instanceof Error ? error.message : String(error),
            }),
            error instanceof Error ? error.stack || '' : String(error),
            integrationContext,
          );
        }
      }

      // Live Redis-backed queue depth, not just what this cycle did - the
      // most direct answer to "is anything actually in the queue right now"
      // without needing to inspect Redis by hand.
      const queueCounts = await this.pollingProducer.getQueueCounts();

      this.logger.logWithContext(
        pollingLogs.cycleComplete.replace({
          count: `${queuedCount} queued, ${skippedCount} skipped, ${due.length} due, queue=${JSON.stringify(queueCounts)}`,
        }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        pollingLogs.unexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      // Don't rethrow - the cron must keep running on the next tick.
    }
  }

  /**
   * Backstop for PollingProducer's 'duplicated'-event self-heal (see
   * onModuleInit there): force-removes completed/failed jobs on a schedule,
   * independent of removeOnComplete/removeOnFail and independent of a
   * collision ever occurring to trigger the reactive handler. Grace period
   * is generous (5 min) since this isn't the primary cleanup path - it's
   * insurance against that path being broken in some way we haven't seen
   * yet.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async cleanupFinishedJobs(): Promise<void> {
    if (!INTEGRATIONS_ENABLED) {
      return;
    }

    const context = {
      module: 'PollingScheduler',
      method: 'cleanupFinishedJobs',
      ...this.contextService.getLoggingContext(),
    };

    try {
      await this.pollingProducer.cleanFinishedJobs(5 * 60 * 1000, 'cron');
    } catch (error) {
      this.logger.errorWithContext(
        pollingLogs.unexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
  }
}
