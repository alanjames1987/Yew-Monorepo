import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';
// Only for EmbeddingOpenSearchService, used by
// softDeleteByUserIntegrationId's bulk delete cascade to clean up
// embedding chunks - EmbeddingConfigModule has no dependency back on this
// module (or on UserIntegrationModule), so this stays one-directional,
// same shape as every other embedding-related module pairing in this
// codebase.
import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';

// entities

import { UserIntegrationContentEntity } from './entities/user-integration-content.entity';

// controllers

import { UserIntegrationContentController } from './user-integration-content.controller';

// services

import { UserIntegrationContentService } from './user-integration-content.service';
import { OpenSearchContentService } from './opensearch-content.service';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentEntity]),
    forwardRef(() => AuthorizationModule),
    EmbeddingConfigModule,
    OrganizationUserModule,
  ],
  controllers: [UserIntegrationContentController],
  providers: [UserIntegrationContentService, OpenSearchContentService],
  exports: [UserIntegrationContentService, OpenSearchContentService],
})
export class UserIntegrationContentModule {}
