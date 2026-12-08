import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from '../common/database/snake-naming.strategy';

import { UserCreateCommand } from '../v1/user/commands/user-create';
import { UserUpdatePasswordCommand } from '../v1/user/commands/user-update-password';
import { UserEntity } from '../v1/user/entities/user.entity';
import { UserService } from '../v1/user/user.service';

import { OrganizationEntity } from '../v1/organization/entities/organization.entity';
import { OrganizationService } from '../v1/organization/organization.service';
import { OrganizationSetOwnerCommand } from '../v1/organization/commands/organization-set-owner';
import { OrganizationUserEntity } from '../v1/organization-user/entities/organization-user.entity';
import { OrganizationUserService } from '../v1/organization-user/organization-user.service';
import { TeamEntity } from '../v1/team/entities/team.entity';
import { TeamService } from '../v1/team/team.service';
import { TeamUserEntity } from '../v1/team-user/entities/team-user.entity';
import { TeamUserService } from '../v1/team-user/team-user.service';
import { TeamGrantEntity } from '../v1/team-grant/entities/team-grant.entity';
import { PermissionEntity } from '../v1/permission/entities/permission.entity';
import { TeamGrantService } from '../v1/team-grant/team-grant.service';
import { TeamUserIntegrationEntity } from '../v1/team-user-integration/entities/team-user-integration.entity';
import { TeamConfigEntity } from '../v1/team-config/entities/team-config.entity';
import { TeamUserIntegrationService } from '../v1/team-user-integration/team-user-integration.service';

import { UserIntegrationCreateCommand } from '../v1/user-integration/commands/user-integration-create';
import { UserIntegrationEntity } from '../v1/user-integration/entities/user-integration.entity';
import { UserIntegrationService } from '../v1/user-integration/user-integration.service';

import { UserIntegrationContentEntity } from '../v1/user-integration-content/entities/user-integration-content.entity';
import { UserIntegrationContentService } from '../v1/user-integration-content/user-integration-content.service';

import { OpenSearchPingCommand } from '../common/opensearch/commands/opensearch-ping';

// Observability modules required by services
import { ContextModule } from '../common/context/context.module';
import { LoggerModule } from '../common/logger/logger.module';
import { TracingModule } from '../common/tracing/tracing.module';
import { OpenSearchModule } from '../common/opensearch/opensearch.module';

// Integration loader required by UserIntegrationService
import { IntegrationLoaderModule } from '../common/integration-loader/integration-loader.module';

import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  NODE_ENV,
} from '../common/config/secrets';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: POSTGRES_URL || 'localhost',
      port: parseInt(POSTGRES_PORT) || 5432,
      username: POSTGRES_USERNAME || 'postgres',
      password: POSTGRES_PASSWORD || 'postgres',
      database: POSTGRES_DB || 'yew',
      autoLoadEntities: true,
      synchronize: false,
      logging: NODE_ENV === 'development',
      namingStrategy: new SnakeNamingStrategy(),
    }),

    // Import entities directly, bypassing feature modules and their dependencies
    TypeOrmModule.forFeature([
      UserEntity,
      OrganizationEntity,
      OrganizationUserEntity,
      TeamEntity,
      TeamUserEntity,
      TeamGrantEntity,
      TeamUserIntegrationEntity,
      TeamConfigEntity,
      PermissionEntity,
      UserIntegrationEntity,
      UserIntegrationContentEntity,
    ]),

    // Import observability modules for service dependencies
    ContextModule,
    LoggerModule,
    TracingModule,

    // OpenSearch client (Global module, but explicit for clarity in the
    // narrower CLI context - provides OPENSEARCH_CLIENT)
    OpenSearchModule,

    // Import integration loader for UserIntegrationService
    IntegrationLoaderModule,
  ],
  providers: [
    // Services
    UserService,
    OrganizationService,
    OrganizationUserService,
    TeamService,
    TeamUserService,
    TeamGrantService,
    TeamUserIntegrationService,
    UserIntegrationService,
    UserIntegrationContentService,
    // Commands
    UserCreateCommand,
    UserUpdatePasswordCommand,
    OrganizationSetOwnerCommand,
    UserIntegrationCreateCommand,
    OpenSearchPingCommand,
  ],
})
export class CliModule {}
