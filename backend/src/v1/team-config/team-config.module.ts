import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { TeamConfigEntity } from './entities/team-config.entity';
import { TeamConfigController } from './team-config.controller';
import { TeamConfigService } from './team-config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TeamConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [TeamConfigController],
  providers: [TeamConfigService],
  exports: [TeamConfigService],
})
export class TeamConfigModule {}
