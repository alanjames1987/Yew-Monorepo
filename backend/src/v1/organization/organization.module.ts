import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { OrganizationUserModule } from '../organization-user/organization-user.module';
import { TeamModule } from '../team/team.module';
import { TeamUserModule } from '../team-user/team-user.module';

import { OrganizationEntity } from './entities/organization.entity';

import { OrganizationController } from './organization.controller';

import { OrganizationService } from './organization.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrganizationEntity]),
    forwardRef(() => AuthorizationModule),
    OrganizationUserModule,
    TeamModule,
    TeamUserModule,
  ],
  controllers: [OrganizationController],
  providers: [OrganizationService],
  exports: [OrganizationService],
})
export class OrganizationModule {}
