import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { UserIntegrationModule } from '../../v1/user-integration/user-integration.module';

import { CredentialService } from './credential.service';
import { OauthRefreshLockService } from './oauth-refresh-lock.service';
import { OauthRefreshLockEntity } from './entities/oauth-refresh-lock.entity';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([OauthRefreshLockEntity]),
    UserIntegrationModule,
  ],
  providers: [CredentialService, OauthRefreshLockService],
  exports: [CredentialService, OauthRefreshLockService],
})
export class CredentialModule {}
