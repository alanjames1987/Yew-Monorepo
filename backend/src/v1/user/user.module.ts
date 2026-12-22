import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';
// Only for UserIntegrationService, used by deleteOne() to cascade a
// user's soft-delete down to their user_integration rows (which in turn
// cascades to content) - see UserService.deleteOne(). UserIntegrationModule
// has no dependency back on this module, so this stays one-directional.
import { UserIntegrationModule } from '../user-integration/user-integration.module';
// New accounts join an organization and team; deleted ones leave every
// organization. None of these modules depend back on this one.
import { OrganizationModule } from '../organization/organization.module';
import { OrganizationUserModule } from '../organization-user/organization-user.module';
import { TeamUserModule } from '../team-user/team-user.module';
// First run logs the new account in (UserSessionModule imports this one too)
import { UserSessionModule } from '../user-session/user-session.module';

// entities

import { UserEntity } from './entities/user.entity';

// controllers

import { UserController } from './user.controller';

// services

import { UserService } from './user.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity]),
    forwardRef(() => AuthorizationModule),
    UserIntegrationModule,
    OrganizationModule,
    OrganizationUserModule,
    TeamUserModule,
    forwardRef(() => UserSessionModule),
  ],
  controllers: [UserController],
  providers: [UserService],
  exports: [UserService],
})
export class UserModule {}
