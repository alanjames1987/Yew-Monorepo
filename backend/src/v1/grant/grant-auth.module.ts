import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { TeamGrantEntity } from '../team-grant/entities/team-grant.entity';
import { PermissionEntity } from '../permission/entities/permission.entity';

import { GrantAuthService } from './grant-auth.service';

// @Global for the same reason as ApiKeyAuthModule: GrantGuard is instantiated
// in whichever module uses it, so the grant lookup must resolve everywhere.
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([TeamGrantEntity, PermissionEntity])],
  providers: [GrantAuthService],
  exports: [GrantAuthService],
})
export class GrantAuthModule {}
