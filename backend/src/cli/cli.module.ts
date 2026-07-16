import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

import { UserCreateCommand } from '../v1/user/commands/user-create';
import { UserUpdatePasswordCommand } from '../v1/user/commands/user-update-password';
import { UserEntity } from '../v1/user/entities/user.entity';
import { UserService } from '../v1/user/user.service';

import { UserIntegrationCreateCommand } from '../v1/user-integration/commands/user-integration-create';
import { UserIntegrationEntity } from '../v1/user-integration/entities/user-integration.entity';
import { UserIntegrationService } from '../v1/user-integration/user-integration.service';

import { UserIntegrationContentEntity } from '../v1/user-integration-content/entities/user-integration-content.entity';
import { UserIntegrationContentService } from '../v1/user-integration-content/user-integration-content.service';

import { ElasticsearchPingCommand } from '../common/elasticsearch/commands/elasticsearch-ping';

// Observability modules required by services
import { ContextModule } from '../common/context/context.module';
import { LoggerModule } from '../common/logger/logger.module';
import { TracingModule } from '../common/tracing/tracing.module';
import { ElasticsearchModule } from '../common/elasticsearch/elasticsearch.module';

// Integration loader required by UserIntegrationService
import { IntegrationLoaderModule } from '../common/integration-loader/integration-loader.module';

import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  NODE_ENV,
  REDIS_CONNECTION_URL,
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
      UserIntegrationEntity,
      UserIntegrationContentEntity,
    ]),

    // Import observability modules for service dependencies
    ContextModule,
    LoggerModule,
    TracingModule,

    // Elasticsearch client (Global module, but explicit for clarity in the
    // narrower CLI context - provides ELASTICSEARCH_CLIENT)
    ElasticsearchModule,

    // Import integration loader for UserIntegrationService
    IntegrationLoaderModule,

    // UserIntegrationService injects the shared 'task-runner' Bull queue
    // (@InjectQueue('task-runner')) even though CLI commands never enqueue
    // jobs through it - the DI token still has to exist in this module's
    // context or Nest fails to resolve UserIntegrationService entirely, with
    // the underlying error swallowed by nest-commander's disabled logger
    // (see docs/docs/backend/cli/writing-commands.md troubleshooting notes).
    // Same registration as PollingModule/UserIntegrationModule.
    BullModule.forRoot({
      redis: REDIS_CONNECTION_URL,
    }),
    BullModule.registerQueue({ name: 'task-runner' }),
  ],
  providers: [
    // Services
    UserService,
    UserIntegrationService,
    UserIntegrationContentService,
    // Commands
    UserCreateCommand,
    UserUpdatePasswordCommand,
    UserIntegrationCreateCommand,
    ElasticsearchPingCommand,
  ],
})
export class CliModule {}
