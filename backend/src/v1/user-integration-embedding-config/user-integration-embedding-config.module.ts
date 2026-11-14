import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { UserIntegrationModule } from '../user-integration/user-integration.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';
import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';

import { UserIntegrationEmbeddingConfigEntity } from './entities/user-integration-embedding-config.entity';

import { UserIntegrationEmbeddingConfigController } from './user-integration-embedding-config.controller';

import { UserIntegrationEmbeddingConfigService } from './user-integration-embedding-config.service';
import { EmbeddingIndexerService } from './embedding-indexer.service';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';
import { EmbeddingReindexProcessor } from './embedding-reindex.processor';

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
    // Same queue connection PollingModule registers (BullModule.forRoot is
    // called once there) - same pattern UserIntegrationModule already uses
    // for 'task-runner'. A dedicated queue, not a job type tacked onto
    // 'task-runner', so a big reindex doesn't compete with that queue's
    // global 10 jobs/sec throttle for real integration syncs.
    BullModule.registerQueue({ name: 'embedding-reindex' }),
  ],
  controllers: [UserIntegrationEmbeddingConfigController],
  providers: [
    UserIntegrationEmbeddingConfigService,
    EmbeddingIndexerService,
    EmbeddingReindexProducer,
    // Bull consumer - gated off (with the poller) when RUN_WORKERS=false so a
    // local instance on prod Redis won't process production reindex jobs.
    ...(process.env.RUN_WORKERS === 'false' ? [] : [EmbeddingReindexProcessor]),
  ],
  exports: [
    UserIntegrationEmbeddingConfigService,
    EmbeddingIndexerService,
    EmbeddingReindexProducer,
  ],
})
export class UserIntegrationEmbeddingConfigModule {}
