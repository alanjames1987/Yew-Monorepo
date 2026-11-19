import { Module } from '@nestjs/common';

import { CredentialModule } from '../../common/credential/credential.module';
import { REDIS_CONNECTION_URL } from '../../common/config/secrets';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';
import { PollingModule } from '../../integration/_polling/polling.module';

import { InternalWorkerController } from './internal-worker.controller';

// The internal worker API (Epic Ur41rC5J, Phase 3 step 4 / Phase 4). Loaded
// by every process that runs the API side of polling (PURPOSE unset or
// 'api'), since integration workers - in this process or another container -
// call it. Not loaded with RUN_WORKERS=false (no background work at all).
// CredentialModule.forRoot is registered here too, matching PollingModule.
@Module({
  imports: [
    CredentialModule.forRoot(REDIS_CONNECTION_URL),
    IntegrationConfigModule,
    UserIntegrationContentModule,
    UserIntegrationModule,
    // TaskRunnerService + ResultIngestQueue for task-event / results.
    PollingModule,
  ],
  controllers: [InternalWorkerController],
})
export class InternalWorkerModule {}
