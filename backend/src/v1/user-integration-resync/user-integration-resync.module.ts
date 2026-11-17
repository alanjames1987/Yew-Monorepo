import { Module, forwardRef } from '@nestjs/common';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';
import { PollingModule } from '../../integration/_polling/polling.module';

import { UserIntegrationResyncController } from './user-integration-resync.controller';

// Thin action module for the force re-sync endpoint. Imports PollingModule
// purely to inject PollingProducer (exported from there) - which is why this
// module is co-gated with PollingModule in app.module.ts behind RUN_WORKERS:
// importing PollingModule here would otherwise pull the whole polling machinery
// (scheduler @Cron, processor @Process) back in even when workers are meant to
// be off, and there's no point exposing a re-sync when no worker will drain the
// queue it feeds.
@Module({
  imports: [
    forwardRef(() => AuthorizationModule),
    UserIntegrationModule,
    PollingModule,
  ],
  controllers: [UserIntegrationResyncController],
})
export class UserIntegrationResyncModule {}
