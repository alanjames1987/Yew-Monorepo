import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { EmbeddingConfigEntity } from './entities/embedding-config.entity';

import { EmbeddingConfigController } from './embedding-config.controller';

import { EmbeddingConfigService } from './embedding-config.service';
import { EmbeddingOpenSearchService } from './embedding-opensearch.service';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

// Scoped to embedding_config itself - create/validate/provision, list,
// get. Attaching a config to an integration lives in
// UserIntegrationEmbeddingConfigModule, which depends on this module
// (not the reverse) for ownership checks and OpenSearch access - see
// that module's comment for why that one-directional shape avoids a
// circular dependency.
@Module({
  imports: [
    OrganizationUserModule,
    TypeOrmModule.forFeature([EmbeddingConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [EmbeddingConfigController],
  providers: [EmbeddingConfigService, EmbeddingOpenSearchService],
  exports: [EmbeddingConfigService, EmbeddingOpenSearchService],
})
export class EmbeddingConfigModule {}
