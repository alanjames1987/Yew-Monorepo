import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { TeamModule } from '../team/team.module';
import { TeamUserModule } from '../team-user/team-user.module';
import { TeamUserIntegrationModule } from '../team-user-integration/team-user-integration.module';
import { OrganizationGrantModule } from '../organization-grant/organization-grant.module';

import { OrganizationUserEntity } from './entities/organization-user.entity';

import { OrganizationUserController } from './organization-user.controller';

import { OrganizationUserService } from './organization-user.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrganizationUserEntity]),
    forwardRef(() => AuthorizationModule),
    TeamModule,
    TeamUserModule,
    TeamUserIntegrationModule,
    OrganizationGrantModule,
  ],
  controllers: [OrganizationUserController],
  providers: [OrganizationUserService],
  exports: [OrganizationUserService],
})
export class OrganizationUserModule {}
