import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { OauthAccessTokenModule } from '../oauth-access-token/oauth-access-token.module';

import { OauthRefreshTokenEntity } from './entities/oauth-refresh-token.entity';

import { OauthRefreshTokenController } from './oauth-refresh-token.controller';

import { OauthRefreshTokenService } from './oauth-refresh-token.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OauthRefreshTokenEntity]),
    OauthAccessTokenModule,
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [OauthRefreshTokenController],
  providers: [OauthRefreshTokenService],
  exports: [OauthRefreshTokenService],
})
export class OauthRefreshTokenModule {}
