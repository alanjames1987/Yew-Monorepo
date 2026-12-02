import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { UserIntegrationEmbeddingConfigModule } from '../user-integration-embedding-config/user-integration-embedding-config.module';

// entities

import { UserIntegrationEntity } from './entities/user-integration.entity';

// controllers

import { UserIntegrationController } from './user-integration.controller';

// services

import { UserIntegrationService } from './user-integration.service';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationEntity]),
    forwardRef(() => AuthorizationModule),
    IntegrationLoaderModule,
    // Needed so deleteOne() can cascade the soft delete to this
    // integration's content rows - see UserIntegrationService.deleteOne().
    UserIntegrationContentModule,
    // Supplies the per-user integration-type config to the OAuth authorize/
    // callback flow (Trello X3rgINAD).
    IntegrationConfigModule,
    // New integrations join their creator's organization (Trello yZHpHevi)
    OrganizationUserModule,
    // createOne attaches always-apply embedding configs to every new
    // integration. That module imports this one back (ownership checks), so
    // both sides use forwardRef.
    forwardRef(() => UserIntegrationEmbeddingConfigModule),
  ],
  controllers: [UserIntegrationController],
  providers: [UserIntegrationService],
  exports: [UserIntegrationService],
})
export class UserIntegrationModule {}
