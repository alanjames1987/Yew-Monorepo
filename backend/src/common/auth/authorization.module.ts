import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationGuard } from './authorization.guard';

import { UserModule } from '../../v1/user/user.module';

import { ApiKeyEntity } from '../../v1/api-key/entities/api-key.entity';

// The guard owns its own ApiKeyEntity repository (rather than importing
// ApiKeyModule) so that API-key auth adds no AuthorizationModule <-> ApiKeyModule
// cycle. TypeOrmModule is re-exported so the repository resolves wherever the
// guard is instantiated, exactly as UserModule is re-exported for UserService.
@Module({
  imports: [UserModule, TypeOrmModule.forFeature([ApiKeyEntity])],
  providers: [AuthorizationGuard],
  exports: [UserModule, TypeOrmModule],
})
export class AuthorizationModule {}
