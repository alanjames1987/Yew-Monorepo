import { Module } from '@nestjs/common';

import { UserSessionModule } from '../user-session/user-session.module';
import { OauthClientModule } from '../oauth-client/oauth-client.module';
import { OauthConsentModule } from '../oauth-consent/oauth-consent.module';
import { OauthAccessTokenModule } from '../oauth-access-token/oauth-access-token.module';
import { OauthRefreshTokenModule } from '../oauth-refresh-token/oauth-refresh-token.module';

import { OauthFlowController } from './oauth-flow.controller';
import { OauthCodeService } from './oauth-code.service';

@Module({
  imports: [
    UserSessionModule,
    OauthClientModule,
    OauthConsentModule,
    OauthAccessTokenModule,
    OauthRefreshTokenModule,
  ],
  controllers: [OauthFlowController],
  providers: [OauthCodeService],
})
export class OauthFlowModule {}
