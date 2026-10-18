import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { AgentConfigEntity } from './entities/agent-config.entity';

import { AgentConfigController } from './agent-config.controller';

import { AgentConfigService } from './agent-config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AgentConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [AgentConfigController],
  providers: [AgentConfigService],
  exports: [AgentConfigService],
})
export class AgentConfigModule {}
