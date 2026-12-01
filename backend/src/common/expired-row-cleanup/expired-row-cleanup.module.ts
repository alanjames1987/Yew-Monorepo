import { Module } from '@nestjs/common';

import { CredentialModule } from '../credential/credential.module';
import { SessionModule } from '../session/session.module';
import { OauthFlowModule } from '../../v1/oauth-flow/oauth-flow.module';

import { ExpiredRowCleanupService } from './expired-row-cleanup.service';

@Module({
  imports: [CredentialModule, SessionModule, OauthFlowModule],
  providers: [ExpiredRowCleanupService],
})
export class ExpiredRowCleanupModule {}
