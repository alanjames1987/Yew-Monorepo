import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';
import { RagConfigModule } from '../rag-config/rag-config.module';
import { AgentConfigModule } from '../agent-config/agent-config.module';

// entities

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import { SearchQueryEntity } from './entities/search-query.entity';

// controllers

import { SearchController } from './search.controller';

// services

import { SearchService } from './search.service';
import { SearchQueryService } from './search-query.service';
import { SearchSummaryService } from './search-summary.service';
import { SearchAgentService } from './search-agent.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentEntity, SearchQueryEntity]),
    forwardRef(() => AuthorizationModule),
    EmbeddingConfigModule,
    RagConfigModule,
    AgentConfigModule,
  ],
  controllers: [SearchController],
  providers: [
    SearchService,
    SearchQueryService,
    SearchSummaryService,
    SearchAgentService,
  ],
  exports: [SearchService, SearchQueryService],
})
export class SearchModule {}
