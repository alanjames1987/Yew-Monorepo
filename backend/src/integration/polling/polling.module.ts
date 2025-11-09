import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';

import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';
import { UserIntegrationModule } from '../../v1/user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../../v1/user-integration-content/user-integration-content.module';

import { PollingScheduler } from './polling.scheduler';
import { PollingProducer } from './polling.producer';
import { PollingProcessor } from './polling.processor';
import { PollingService } from './polling.service';
import { PollingLoader } from './polling.loader';

import { REDIS_URL } from '../../common/config/secrets';

@Module({
  imports: [
    BullModule.forRoot({
      redis: {
        host: REDIS_URL || 'localhost',
        port: 6379,
      },
    }),
    BullModule.registerQueue({
      name: 'task-runner',
    }),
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
