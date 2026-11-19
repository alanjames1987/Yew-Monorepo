/**
 * NOTE (Epic Ur41rC5J, Phase 4): this is now the API side of polling only -
 * scheduling, enqueueing, result ingest and the task ledger. Running
 * integration tasks (PollingProcessor, BackendClient, ResultSubmitter,
 * TaskEventForwarder) lives in IntegrationWorkerModule, which the
 * integration worker - or the default all-in-one process - loads (see
 * PURPOSE in common/config/secrets.ts).
 *
 * NOTE (Epic Ur41rC5J): Bull is gone - the task-runner queue is Hatchet
 * (TaskRunnerService, Phase 1) and the last BullModule.forRoot was removed
 * with embedding-reindex (UVNgEs2U). The Bull detail below is historical
 * until the docs pass.
 *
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
import { PollingService } from './polling.service';
import { ContentReconciliationService } from './content-reconciliation.service';
import { TaskMirrorService } from './task-mirror.service';
import { TaskRunnerService } from './task-runner.service';
import { TaskResultService } from './task-result.service';
import { ResultIngestQueue } from './result-ingest.queue';

import { REDIS_CONNECTION_URL } from '../../common/config/secrets';

@Module({
  imports: [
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
    TaskRunnerService,
    TaskResultService,
    ResultIngestQueue,
    PollingScheduler,
    PollingProducer,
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
  // TaskRunnerService + ResultIngestQueue: for the internal worker API's
  // task-event and results endpoints (InternalWorkerModule).
  exports: [
    PollingService,
    PollingProducer,
    TaskRunnerService,
    ResultIngestQueue,
  ],
})
export class PollingModule {}
