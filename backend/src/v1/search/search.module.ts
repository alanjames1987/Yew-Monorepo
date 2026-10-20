import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';
import { RagConfigModule } from '../rag-config/rag-config.module';

// entities

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';
import { SearchQueryEntity } from './entities/search-query.entity';

// controllers

import { SearchController } from './search.controller';

// services

import { SearchService } from './search.service';
import { SearchQueryService } from './search-query.service';
import { SearchSummaryService } from './search-summary.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentEntity, SearchQueryEntity]),
    forwardRef(() => AuthorizationModule),
    EmbeddingConfigModule,
    RagConfigModule,
  ],
  controllers: [SearchController],
  providers: [SearchService, SearchQueryService, SearchSummaryService],
  exports: [SearchService, SearchQueryService],
})
export class SearchModule {}
