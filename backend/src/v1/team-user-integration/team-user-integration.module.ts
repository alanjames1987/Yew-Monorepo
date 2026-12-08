import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { TeamUserIntegrationEntity } from './entities/team-user-integration.entity';
import { TeamUserIntegrationController } from './team-user-integration.controller';
import { TeamUserIntegrationService } from './team-user-integration.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TeamUserIntegrationEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [TeamUserIntegrationController],
  providers: [TeamUserIntegrationService],
  exports: [TeamUserIntegrationService],
})
export class TeamUserIntegrationModule {}
