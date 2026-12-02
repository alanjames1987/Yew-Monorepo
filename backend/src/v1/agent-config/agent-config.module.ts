import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { AgentConfigEntity } from './entities/agent-config.entity';
import { AgentConfigHistoryEntity } from './entities/agent-config-history.entity';

import { AgentConfigController } from './agent-config.controller';
import { AgentConfigHistoryController } from './agent-config-history.controller';

import { AgentConfigService } from './agent-config.service';
import { AgentConfigHistoryService } from './agent-config-history.service';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

@Module({
  imports: [
    OrganizationUserModule,
    TypeOrmModule.forFeature([AgentConfigEntity, AgentConfigHistoryEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [AgentConfigController, AgentConfigHistoryController],
  providers: [AgentConfigService, AgentConfigHistoryService],
  exports: [AgentConfigService, AgentConfigHistoryService],
})
export class AgentConfigModule {}
