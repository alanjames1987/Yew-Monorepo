import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';
import { RagConfigModule } from '../rag-config/rag-config.module';
import { AgentConfigModule } from '../agent-config/agent-config.module';
import { RerankConfigModule } from '../rerank-config/rerank-config.module';
import { CitationConfigModule } from '../citation-config/citation-config.module';
import { RagOutputModule } from '../rag-output/rag-output.module';
import { AgentOutputModule } from '../agent-output/agent-output.module';

// entities

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import { SearchQueryEntity } from './entities/search-query.entity';

// controllers

import { SearchController } from './search.controller';
import { SearchQueryController } from './search-query.controller';

// services

import { SearchService } from './search.service';
import { SearchQueryService } from './search-query.service';
import { SearchRagService } from './search-rag.service';
import { SearchAgentService } from './search-agent.service';
import { ContentChunkOpenSearchService } from './chunking/content-chunk-opensearch.service';
import { ContentChunkIndexerService } from './chunking/content-chunk-indexer.service';
import { OrganizationUserModule } from '../organization-user/organization-user.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentEntity, SearchQueryEntity]),
    forwardRef(() => AuthorizationModule),
    EmbeddingConfigModule,
    RagConfigModule,
    AgentConfigModule,
    RerankConfigModule,
    CitationConfigModule,
    RagOutputModule,
    AgentOutputModule,
    OrganizationUserModule,
    UserIntegrationModule,
  ],
  controllers: [SearchController, SearchQueryController],
  providers: [
    SearchService,
    SearchQueryService,
    SearchRagService,
    SearchAgentService,
    ContentChunkOpenSearchService,
    ContentChunkIndexerService,
  ],
  exports: [SearchService, SearchQueryService, ContentChunkIndexerService],
})
export class SearchModule {}
