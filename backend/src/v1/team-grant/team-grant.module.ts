import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { TeamGrantEntity } from './entities/team-grant.entity';
import { TeamGrantController } from './team-grant.controller';
import { TeamGrantService } from './team-grant.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TeamGrantEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [TeamGrantController],
  providers: [TeamGrantService],
  exports: [TeamGrantService],
})
export class TeamGrantModule {}
