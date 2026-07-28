import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';

import { EmbeddingConfigEntity } from './entities/embedding-config.entity';
import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';

import { EmbeddingConfigController } from './embedding-config.controller';

import { EmbeddingConfigService } from './embedding-config.service';
import { EmbeddingElasticsearchService } from './embedding-elasticsearch.service';
import { EmbeddingIndexerService } from './embedding-indexer.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EmbeddingConfigEntity,
      UserIntegrationEmbeddingConfigEntity,
    ]),
    forwardRef(() => AuthorizationModule),
    forwardRef(() => UserIntegrationModule),
    UserIntegrationContentModule,
  ],
  controllers: [EmbeddingConfigController],
  providers: [
    EmbeddingConfigService,
    EmbeddingElasticsearchService,
    EmbeddingIndexerService,
  ],
  exports: [
    EmbeddingConfigService,
    EmbeddingElasticsearchService,
    EmbeddingIndexerService,
  ],
})
export class EmbeddingConfigModule {}
