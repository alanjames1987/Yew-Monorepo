import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';
import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';

import { UserIntegrationEmbeddingConfigController } from './user-integration-embedding-config.controller';

import { UserIntegrationEmbeddingConfigService } from './user-integration-embedding-config.service';
import { EmbeddingIndexerService } from './embedding-indexer.service';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';
import { EmbeddingReindexProcessor } from './embedding-reindex.processor';
import { EmbeddingReindexQueue } from './embedding-reindex.queue';

// Depends on EmbeddingConfigModule (ownership checks + credentials for
// building a LangChain adapter; ES index access for the indexer) -
// deliberately one-directional. EmbeddingConfigModule does not import
// this module back, which is what keeps this pair from being a genuine
// circular dependency despite both concerning "embeddings".
@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationEmbeddingConfigEntity]),
    forwardRef(() => AuthorizationModule),
    // forwardRef: UserIntegrationModule imports this module back, so its
    // createOne can attach always-apply configs to new integrations.
    forwardRef(() => UserIntegrationModule),
    UserIntegrationContentModule,
    EmbeddingConfigModule,
    OrganizationUserModule,
  ],
  controllers: [UserIntegrationEmbeddingConfigController],
  providers: [
    UserIntegrationEmbeddingConfigService,
    EmbeddingIndexerService,
    // A dedicated Hatchet task, not a job type on 'task-runner', so a big
    // reindex doesn't compete with real integration syncs for their slots.
    EmbeddingReindexQueue,
    EmbeddingReindexProducer,
    // Consumer - gated off (with the poller) when RUN_WORKERS=false so a
    // local instance pointed at prod won't process production reindex jobs.
    // Without it no handler is registered and no worker starts.
    ...(process.env.RUN_WORKERS === 'false' ? [] : [EmbeddingReindexProcessor]),
  ],
  exports: [
    UserIntegrationEmbeddingConfigService,
    EmbeddingIndexerService,
    EmbeddingReindexProducer,
  ],
})
export class UserIntegrationEmbeddingConfigModule {}
