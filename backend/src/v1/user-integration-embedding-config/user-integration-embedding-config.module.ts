import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';
import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';

import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';

import { UserIntegrationEmbeddingConfigController } from './user-integration-embedding-config.controller';

import { UserIntegrationEmbeddingConfigService } from './user-integration-embedding-config.service';
import { EmbeddingIndexerService } from './embedding-indexer.service';

// Depends on EmbeddingConfigModule (ownership checks + credentials for
// building a LangChain adapter; ES index access for the indexer) -
// deliberately one-directional. EmbeddingConfigModule does not import
// this module back, which is what keeps this pair from being a genuine
// circular dependency despite both concerning "embeddings".
@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationEmbeddingConfigEntity]),
    forwardRef(() => AuthorizationModule),
    UserIntegrationModule,
    UserIntegrationContentModule,
    EmbeddingConfigModule,
  ],
  controllers: [UserIntegrationEmbeddingConfigController],
  providers: [UserIntegrationEmbeddingConfigService, EmbeddingIndexerService],
  exports: [UserIntegrationEmbeddingConfigService, EmbeddingIndexerService],
})
export class UserIntegrationEmbeddingConfigModule {}
