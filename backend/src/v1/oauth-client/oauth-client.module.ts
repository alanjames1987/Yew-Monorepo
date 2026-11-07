import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { OauthConsentModule } from '../oauth-consent/oauth-consent.module';

import { OauthClientEntity } from './entities/oauth-client.entity';

import { OauthClientController } from './oauth-client.controller';

import { OauthClientService } from './oauth-client.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OauthClientEntity]),
    OauthConsentModule,
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [OauthClientController],
  providers: [OauthClientService],
  exports: [OauthClientService],
})
export class OauthClientModule {}
