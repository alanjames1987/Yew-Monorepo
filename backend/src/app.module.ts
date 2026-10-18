import { Module } from '@nestjs/common';

import { ScheduleModule } from '@nestjs/schedule';

import { TypeOrmModule } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

// integrations

import { IntegrationLoaderModule } from './common/integration-loader/integration-loader.module';
import { IntegrationLoaderService } from './common/integration-loader/integration-loader.service';

// auth modules

import { AuthorizationModule } from './common/auth/authorization.module';

// observability modules

import { ContextModule } from './common/context/context.module';
import { LoggerModule } from './common/logger/logger.module';
import { TracingModule } from './common/tracing/tracing.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { RedisModule } from './common/redis/redis.module';
import { ElasticsearchModule } from './common/elasticsearch/elasticsearch.module';
import { HealthModule } from './common/health/health.module';

// resource modules

import { IntegrationModule } from './v1/integration/integration.module';
import { UserModule } from './v1/user/user.module';
import { UserSessionModule } from './v1/user-session/user-session.module';
import { UserIntegrationModule } from './v1/user-integration/user-integration.module';
import { UserIntegrationContentModule } from './v1/user-integration-content/user-integration-content.module';
import { EmbeddingConfigModule } from './v1/embedding-config/embedding-config.module';
import { UserIntegrationEmbeddingConfigModule } from './v1/user-integration-embedding-config/user-integration-embedding-config.module';
import { RagConfigModule } from './v1/rag-config/rag-config.module';
import { AgentConfigModule } from './v1/agent-config/agent-config.module';
import { SearchModule } from './v1/search/search.module';

import { TestingModule } from './v1/testing/testing.module';

// integration polling

import { PollingModule } from './integration/_polling/polling.module';

// MCP server

import { McpModule } from './mcp/mcp.module';

import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  NODE_ENV,
} from './common/config/secrets';

// app controllers

import {
  HealthCheckController,
  SecretCheckController,
  DatabaseCheckController,
  IntegrationCheckController,
  RootController,
} from './app.controller';

@Module({
  imports: [
    IntegrationLoaderModule,

    ScheduleModule.forRoot(),

    TypeOrmModule.forRoot({
      type: 'postgres',
      host: POSTGRES_URL || 'localhost',
      port: parseInt(POSTGRES_PORT) || 5432,
      username: POSTGRES_USERNAME || 'postgres',
      password: POSTGRES_PASSWORD || 'postgres',
      database: POSTGRES_DB || 'yew',
      ssl:
        NODE_ENV === 'production'
          ? {
              rejectUnauthorized: false,
            }
          : false,
      autoLoadEntities: true,
      synchronize: NODE_ENV !== 'production', // Auto-sync in dev only
      logging: false,
      namingStrategy: new SnakeNamingStrategy(),
    }),

    // Observability modules (all marked as @Global())
    ContextModule,
    LoggerModule,
    TracingModule,
    MetricsModule,
    RedisModule,
    ElasticsearchModule,
    HealthModule,

    AuthorizationModule,

    IntegrationModule,
    UserModule,
    UserSessionModule,
    UserIntegrationModule,
    UserIntegrationContentModule,
    EmbeddingConfigModule,
    UserIntegrationEmbeddingConfigModule,
    RagConfigModule,
    AgentConfigModule,
    SearchModule,

    TestingModule,

    PollingModule,

    McpModule,
  ],
  controllers: [
    HealthCheckController,
    SecretCheckController,
    DatabaseCheckController,
    IntegrationCheckController,
    RootController,
  ],
})
export class AppModule {
  constructor(private readonly integrations: IntegrationLoaderService) {}

  onApplicationBootstrap() {
    this.integrations.registerAll(this);
  }
}
