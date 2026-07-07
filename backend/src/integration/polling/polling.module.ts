import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';

import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';
import { UserIntegrationModule } from '../../v1/user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../../v1/user-integration-content/user-integration-content.module';
import { CredentialModule } from '../../common/credential/credential.module';

import { PollingScheduler } from './polling.scheduler';
import { PollingProducer } from './polling.producer';
import { PollingProcessor } from './polling.processor';
import { PollingService } from './polling.service';

import { REDIS_CONNECTION_URL, NODE_ENV } from '../../common/config/secrets';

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
        // file, etc.), no matter what refreshMode says. removeOnComplete
        // frees the ID as soon as a job finishes successfully; removeOnFail
        // keeps a short history in development for debugging, but frees the
        // ID immediately elsewhere so a failed task can actually be retried
        // on the next cron cycle instead of being stuck forever.
        removeOnComplete: { age: 3600 },
        removeOnFail: { age: 3600 },
        // removeOnFail: NODE_ENV === 'development' ? 1 : true,
      },
    }),
    CredentialModule.forRoot(REDIS_CONNECTION_URL),
    IntegrationLoaderModule,
    UserIntegrationModule,
    UserIntegrationContentModule,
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
