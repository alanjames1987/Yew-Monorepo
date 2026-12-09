import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

// Accepting an invitation creates the account, adds it to the organization
// and team, and signs it in. None of these modules depend back on this one.
import { UserModule } from '../user/user.module';
import { OrganizationUserModule } from '../organization-user/organization-user.module';
import { TeamUserModule } from '../team-user/team-user.module';
import { UserSessionModule } from '../user-session/user-session.module';

import { InvitationEntity } from './entities/invitation.entity';

import { InvitationController } from './invitation.controller';

import { InvitationService } from './invitation.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([InvitationEntity]),
    forwardRef(() => AuthorizationModule),
    UserModule,
    OrganizationUserModule,
    TeamUserModule,
    UserSessionModule,
  ],
  controllers: [InvitationController],
  providers: [InvitationService],
  exports: [InvitationService],
})
export class InvitationModule {}
