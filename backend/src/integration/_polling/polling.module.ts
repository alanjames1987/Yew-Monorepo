/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file, `PollingModule`, wires the whole polling system together for
 * NestJS. It doesn't do any polling itself - instead it registers the Bull
 * `task-runner` queue against Redis, sets the ground rules for how jobs on
 * that queue behave (how many run at once, what happens when one finishes),
 * and declares the five provider classes that do the actual work:
 * `PollingScheduler` (decides what's due), `PollingProducer` (queues jobs),
 * `PollingProcessor` (runs them), `PollingService` (batch-level bookkeeping
 * around saving what they find), and `ContentReconciliationService` (the
 * actual create/update/delete decision per output, called by
 * `PollingService` - see content-reconciliation.service.ts). Only
 * `PollingService` is exported for other modules to inject - the other
 * four run purely because `PollingModule` registers them, not because
 * anything outside this directory calls them directly.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. BullModule.forRoot({ redis: REDIS_CONNECTION_URL })
 *    Connects Bull to Redis once for the whole app. REDIS_CONNECTION_URL
 *    comes from common/config/secrets.ts.
 *
 * 2. BullModule.registerQueue({ name: 'task-runner', limiter, defaultJobOptions })
 *    Declares the single queue every polling job runs through, and its
 *    defaults:
 *      - limiter: { max: 10, duration: 1000 } - global throttle, at most 10
 *        jobs/second across ALL integrations combined.
 *      - defaultJobOptions.priority: 10 - see PollingProducer for the actual
 *        priority scheme (1 = freshest, 10 = deepest backfill).
 *      - defaultJobOptions.removeOnComplete / removeOnFail: true - jobs use
 *        permanent, content-derived ids (PollingProducer.generateJobId), so a
 *        finished job MUST be removed or its id stays "used up" forever and
 *        silently blocks that exact task from ever running again.
 *
 * 3. imports: CredentialModule.forRoot(REDIS_CONNECTION_URL), IntegrationLoaderModule,
 *    UserIntegrationModule, UserIntegrationContentModule, UserIntegrationEmbeddingConfigModule
 *    Everything the four providers below need injected:
 *      - CredentialModule -> CredentialService (OAuth token refresh, used by PollingProcessor)
 *      - IntegrationLoaderModule -> IntegrationLoaderService (loads/instantiates integration plugins)
 *      - UserIntegrationModule -> UserIntegrationService (reads/updates user_integration rows)
 *      - UserIntegrationContentModule -> UserIntegrationContentService, OpenSearchContentService
 *      - UserIntegrationEmbeddingConfigModule -> EmbeddingIndexerService (generates
 *        embeddings for saved content; see that module for why it, not
 *        EmbeddingConfigModule, is imported here)
 *
 * 4. providers: PollingScheduler, PollingProducer, PollingProcessor, PollingService
 *    The four files documented individually in this directory. Registering
 *    them here is what makes PollingScheduler's @Cron() decorators and
 *    PollingProcessor's @Process() decorator actually start running - there
 *    is no other entry point that calls them directly.
 *
 * 5. exports: PollingService
 *    The only thing another module can inject from this one. Used by
 *    integration debug/admin endpoints that need to trigger saveOutput
 *    directly; the scheduler/producer/processor are internal to this module.
 */

import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';

import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';
import { UserIntegrationModule } from '../../v1/user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../../v1/user-integration-content/user-integration-content.module';
import { UserIntegrationEmbeddingConfigModule } from '../../v1/user-integration-embedding-config/user-integration-embedding-config.module';
import { IntegrationConfigModule } from '../../v1/integration-config/integration-config.module';
import { CredentialModule } from '../../common/credential/credential.module';
import { SearchModule } from '../../v1/search/search.module';
import { UserIntegrationContentTaskModule } from '../../v1/user-integration-content-task/user-integration-content-task.module';

import { PollingScheduler } from './polling.scheduler';
import { PollingProducer } from './polling.producer';
import { PollingProcessor } from './polling.processor';
import { PollingService } from './polling.service';
import { ContentReconciliationService } from './content-reconciliation.service';
import { TaskMirrorService } from './task-mirror.service';

import {
  REDIS_CONNECTION_URL,
  TASK_RUNNER_CONCURRENCY,
} from '../../common/config/secrets';

@Module({
  imports: [
    BullModule.forRoot({
      redis: REDIS_CONNECTION_URL,
    }),
    BullModule.registerQueue({
      name: 'task-runner',
      limiter: {
        // Global throttle, kept in lockstep with the processor concurrency
        // (polling.processor.ts) via the same env var so the two can't drift.
        // History: raised 10 -> 50 -> 100 to drain high-volume backfills fast
        // once embedding moved off the local GPU to DeepInfra, then made
        // env-driven (default 10) after an unthrottled Jellyfin image-subtitle
        // OCR backfill pegged every core and starved co-located Jellyfin
        // transcoding + the live API. This is a blunt global lever shared by
        // every integration - the real fix is per-user-integration concurrency
        // (Trello 5oPpAOkv).
        max: TASK_RUNNER_CONCURRENCY,
        duration: 1000,
      },
      defaultJobOptions: {
        // Priority levels (gradual degradation):
        // 1 = 'start' tasks from cron (highest)
        // 2 = First generation (email list page 1, downloads from fresh sync)
        // 3 = Second generation (page 2, or downloads from page 1)
        // 4 = Third generation
        // 5+ = Deeper generations
        // 10 = Maximum (lowest priority, deep backfill tasks)
        priority: 10,
        // Jobs use content-derived, permanent jobIds for dedup (see
        // PollingProducer.generateJobId) - without cleanup, a completed or
        // failed job's ID is "used up" forever, silently blocking any future
        // re-run of that exact task (re-crawling a page, re-downloading a
        // file, etc.), no matter what refreshMode says. Always remove on
        // both complete and fail, in every environment - failure detail
        // belongs in the logs (see PollingProcessor's error logging), not
        // in leftover Redis job records, which just accumulate forever
        // since nothing else sweeps the queue.
        removeOnComplete: true,
        removeOnFail: true,
      },
    }),
    CredentialModule.forRoot(REDIS_CONNECTION_URL),
    IntegrationLoaderModule,
    UserIntegrationModule,
    UserIntegrationContentModule,
    UserIntegrationEmbeddingConfigModule,
    IntegrationConfigModule,
    SearchModule,
    UserIntegrationContentTaskModule,
  ],
  providers: [
    PollingScheduler,
    PollingProducer,
    PollingProcessor,
    PollingService,
    ContentReconciliationService,
    TaskMirrorService,
  ],
  // PollingProducer is exported so the force re-sync endpoint
  // (UserIntegrationResyncModule) can enqueue a forced `start` task through
  // the one canonical producer, rather than duplicating the jobData contract.
  // That resync module is co-gated with PollingModule in app.module.ts
  // (both behind RUN_WORKERS) - there is no point offering a re-sync when no
  // worker is running to process the queue it feeds.
  exports: [PollingService, PollingProducer],
})
export class PollingModule {}
