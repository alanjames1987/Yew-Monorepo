import { Module } from '@nestjs/common';

import { ContextModule } from '../../common/context/context.module';
import { LoggerModule } from '../../common/logger/logger.module';
import { TracingModule } from '../../common/tracing/tracing.module';
import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';

import { PollingProcessor } from './polling.processor';
import { TaskRunnerService } from './task-runner.service';
import { BackendClient } from './backend-client';
import { ResultSubmitter } from './result-submitter';
import { TaskEventForwarder } from './task-event-forwarder';

/**
 * The integration task worker (Epic Ur41rC5J, Phase 4): runs Hatchet's
 * `run-integration-task` - loads the integration, runs the task, hands the
 * result back. Everything it needs from the backend goes through the
 * internal worker API (BackendClient); results go through the ingest queue
 * (ResultSubmitter); lifecycle events to the ledger (TaskEventForwarder).
 *
 * It deliberately imports NO database, OpenSearch, Redis or HTTP-API module,
 * and must stay that way: booted on its own (PURPOSE=integration, see
 * main.ts) a missing provider fails at startup, so nothing here can quietly
 * reach for a repository. integration-worker.module.spec.ts boots it with no
 * database configured to keep that true.
 *
 * Loaded on its own with PURPOSE=integration, and alongside AppModule's API
 * modules in the default all-in-one process - the same code path either
 * way; in all-in-one the internal API calls just go over localhost.
 */
@Module({
  imports: [
    ContextModule,
    LoggerModule,
    TracingModule,
    IntegrationLoaderModule,
  ],
  providers: [
    TaskRunnerService,
    BackendClient,
    ResultSubmitter,
    TaskEventForwarder,
    PollingProcessor,
  ],
})
export class IntegrationWorkerModule {}
