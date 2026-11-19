import { Module } from '@nestjs/common';

import { CredentialModule } from '../../common/credential/credential.module';
import { REDIS_CONNECTION_URL } from '../../common/config/secrets';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';

import { InternalWorkerController } from './internal-worker.controller';

// The internal worker API (Epic Ur41rC5J, Phase 3 step 4). Loaded in every
// backend process - including an API-only one (RUN_WORKERS=false) - since
// workers in other processes call it. Registers CredentialModule itself
// because PollingModule (its other registrant) isn't loaded API-only.
@Module({
  imports: [
    CredentialModule.forRoot(REDIS_CONNECTION_URL),
    IntegrationConfigModule,
    UserIntegrationContentModule,
    UserIntegrationModule,
  ],
  controllers: [InternalWorkerController],
})
export class InternalWorkerModule {}
