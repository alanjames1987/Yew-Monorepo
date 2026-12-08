import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { TeamEntity } from './entities/team.entity';
import { TeamGrantModule } from '../team-grant/team-grant.module';

import { TeamController } from './team.controller';

import { TeamService } from './team.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TeamEntity]),
    forwardRef(() => AuthorizationModule),
    TeamGrantModule,
  ],
  controllers: [TeamController],
  providers: [TeamService],
  exports: [TeamService],
})
export class TeamModule {}
