import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { EmbeddingConfigEntity } from './entities/embedding-config.entity';

import { EmbeddingConfigController } from './embedding-config.controller';

import { EmbeddingConfigService } from './embedding-config.service';
import { EmbeddingElasticsearchService } from './embedding-elasticsearch.service';

// Scoped to embedding_config itself - create/validate/provision, list,
// get. Attaching a config to an integration lives in
// UserIntegrationEmbeddingConfigModule, which depends on this module
// (not the reverse) for ownership checks and Elasticsearch access - see
// that module's comment for why that one-directional shape avoids a
// circular dependency.
@Module({
  imports: [
    TypeOrmModule.forFeature([EmbeddingConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [EmbeddingConfigController],
  providers: [EmbeddingConfigService, EmbeddingElasticsearchService],
  exports: [EmbeddingConfigService, EmbeddingElasticsearchService],
})
export class EmbeddingConfigModule {}
