import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { OauthAccessTokenEntity } from './entities/oauth-access-token.entity';

import { OauthAccessTokenController } from './oauth-access-token.controller';

import { OauthAccessTokenService } from './oauth-access-token.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OauthAccessTokenEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [OauthAccessTokenController],
  providers: [OauthAccessTokenService],
  exports: [OauthAccessTokenService],
})
export class OauthAccessTokenModule {}
