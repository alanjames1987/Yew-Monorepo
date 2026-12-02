import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { TeamUserEntity } from './entities/team-user.entity';

import { TeamUserController } from './team-user.controller';

import { TeamUserService } from './team-user.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TeamUserEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [TeamUserController],
  providers: [TeamUserService],
  exports: [TeamUserService],
})
export class TeamUserModule {}
