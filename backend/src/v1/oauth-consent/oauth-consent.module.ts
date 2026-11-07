import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { OauthAccessTokenModule } from '../oauth-access-token/oauth-access-token.module';
import { OauthRefreshTokenModule } from '../oauth-refresh-token/oauth-refresh-token.module';

import { OauthConsentEntity } from './entities/oauth-consent.entity';

import { OauthConsentController } from './oauth-consent.controller';

import { OauthConsentService } from './oauth-consent.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OauthConsentEntity]),
    OauthAccessTokenModule,
    OauthRefreshTokenModule,
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [OauthConsentController],
  providers: [OauthConsentService],
  exports: [OauthConsentService],
})
export class OauthConsentModule {}
