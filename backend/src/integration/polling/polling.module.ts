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
import { PollingLoader } from './polling.loader';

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
    PollingLoader,
  ],
  exports: [PollingService],
})
export class PollingModule {}
