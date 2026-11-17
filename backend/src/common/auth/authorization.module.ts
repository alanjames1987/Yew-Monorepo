import { Module } from '@nestjs/common';

import { AuthorizationGuard } from './authorization.guard';

import { UserModule } from '../../v1/user/user.module';

// The guard also resolves API keys via ApiKeyAuthService, which comes from the
// @Global ApiKeyAuthModule (not imported here) so it is available in every
// context where the guard is instantiated.
@Module({
  imports: [UserModule],
  providers: [AuthorizationGuard],
  exports: [UserModule],
})
export class AuthorizationModule {}
