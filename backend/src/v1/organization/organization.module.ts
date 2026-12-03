import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { OrganizationUserModule } from '../organization-user/organization-user.module';
import { TeamModule } from '../team/team.module';
// GrantModule reaches back here through AuthorizationModule -> UserModule
import { GrantModule } from '../grant/grant.module';

import { OrganizationEntity } from './entities/organization.entity';

import { OrganizationController } from './organization.controller';

import { OrganizationService } from './organization.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrganizationEntity]),
    forwardRef(() => AuthorizationModule),
    OrganizationUserModule,
    TeamModule,
    forwardRef(() => GrantModule),
  ],
  controllers: [OrganizationController],
  providers: [OrganizationService],
  exports: [OrganizationService],
})
export class OrganizationModule {}
