import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { SearchQueryEntity } from '../search/entities/search-query.entity';
import { AgentOutputEntity } from './entities/agent-output.entity';

import { AgentOutputController } from './agent-output.controller';

import { AgentOutputService } from './agent-output.service';

// Owns the agent_output resource - the generated agent answer for a search.
// Exports AgentOutputService so the search flow can inject it to claim (up
// front) and complete (at the end) an answer. Registers SearchQueryEntity
// alongside its own entity so the service can validate the target search
// exists before claiming.
@Module({
  imports: [
    TypeOrmModule.forFeature([AgentOutputEntity, SearchQueryEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [AgentOutputController],
  providers: [AgentOutputService],
  exports: [AgentOutputService],
})
export class AgentOutputModule {}
