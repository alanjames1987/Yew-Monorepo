import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ApiKeyEntity } from './entities/api-key.entity';

import { ApiKeyAuthService } from './api-key-auth.service';

// @Global so ApiKeyAuthService is available application-wide. AuthorizationGuard
// and McpAuthorizationGuard are instantiated in the context of whichever module
// uses @UseGuards(AuthorizationGuard) (e.g. UserSessionModule), so the API-key
// lookup must resolve in every such context - a global export is the reliable
// way to do that without a web of per-module imports or a module cycle. No guard
// is imported here, so there is no AuthorizationModule <-> api-key cycle.
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([ApiKeyEntity])],
  providers: [ApiKeyAuthService],
  exports: [ApiKeyAuthService],
})
export class ApiKeyAuthModule {}
