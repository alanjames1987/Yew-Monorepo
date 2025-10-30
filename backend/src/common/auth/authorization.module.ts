import { Module } from '@nestjs/common';

import { AuthorizationGuard } from './authorization.guard';

import { UserModule } from '../../v1/user/user.module';

@Module({
  imports: [UserModule],
  providers: [AuthorizationGuard],
  exports: [UserModule],
})
export class AuthorizationModule {}
