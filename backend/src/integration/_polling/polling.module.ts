import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';

import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';
import { UserIntegrationModule } from '../../v1/user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../../v1/user-integration-content/user-integration-content.module';
import { UserIntegrationEmbeddingConfigModule } from '../../v1/user-integration-embedding-config/user-integration-embedding-config.module';
import { CredentialModule } from '../../common/credential/credential.module';

import { PollingScheduler } from './polling.scheduler';
import { PollingProducer } from './polling.producer';
import { PollingProcessor } from './polling.processor';
import { PollingService } from './polling.service';

import { REDIS_CONNECTION_URL } from '../../common/config/secrets';

@Module({
  imports: [
    BullModule.forRoot({
      redis: REDIS_CONNECTION_URL,
    }),
    BullModule.registerQueue({
      name: 'task-runner',
      limiter: {
        // Global throttle to keep crawler throughput safe by default
        max: 10,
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
  ],
  providers: [
    PollingScheduler,
    PollingProducer,
    PollingProcessor,
    PollingService,
  ],
  exports: [PollingService],
})
export class PollingModule {}
