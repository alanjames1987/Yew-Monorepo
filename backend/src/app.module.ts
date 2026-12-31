import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';

import { ScheduleModule } from '@nestjs/schedule';

import { TypeOrmModule } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from './common/database/snake-naming.strategy';
import { OrganizationQueryMiddleware } from './common/organization/organization-query.middleware';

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
import { SessionModule } from './common/session/session.module';
import { ExpiredRowCleanupModule } from './common/expired-row-cleanup/expired-row-cleanup.module';
import { OpenSearchModule } from './common/opensearch/opensearch.module';
import { HealthModule } from './common/health/health.module';

// resource modules

import { IntegrationModule } from './v1/integration/integration.module';
import { UserModule } from './v1/user/user.module';
import { OrganizationModule } from './v1/organization/organization.module';
import { OrganizationUserModule } from './v1/organization-user/organization-user.module';
import { TeamModule } from './v1/team/team.module';
import { TeamUserModule } from './v1/team-user/team-user.module';
import { UserSessionModule } from './v1/user-session/user-session.module';
import { UserIntegrationModule } from './v1/user-integration/user-integration.module';
import { UserIntegrationContentModule } from './v1/user-integration-content/user-integration-content.module';
import { EmbeddingConfigModule } from './v1/embedding-config/embedding-config.module';
import { UserIntegrationEmbeddingConfigModule } from './v1/user-integration-embedding-config/user-integration-embedding-config.module';
import { RagConfigModule } from './v1/rag-config/rag-config.module';
import { AgentConfigModule } from './v1/agent-config/agent-config.module';
import { IntegrationConfigModule } from './v1/integration-config/integration-config.module';
import { ApiKeyModule } from './v1/api-key/api-key.module';
import { ApiKeyAuthModule } from './v1/api-key/api-key-auth.module';
import { GrantAuthModule } from './v1/grant/grant-auth.module';
import { OrganizationGrantModule } from './v1/organization-grant/organization-grant.module';
import { TeamUserIntegrationModule } from './v1/team-user-integration/team-user-integration.module';
import { InvitationModule } from './v1/invitation/invitation.module';
import { UserIntegrationContentTaskModule } from './v1/user-integration-content-task/user-integration-content-task.module';
import { RerankConfigModule } from './v1/rerank-config/rerank-config.module';
import { CitationConfigModule } from './v1/citation-config/citation-config.module';
import { UserSettingModule } from './v1/user-setting/user-setting.module';
import { TutorialStatusModule } from './v1/tutorial-status/tutorial-status.module';
import { SearchModule } from './v1/search/search.module';
import { RagOutputModule } from './v1/rag-output/rag-output.module';
import { AgentOutputModule } from './v1/agent-output/agent-output.module';
import { OauthClientModule } from './v1/oauth-client/oauth-client.module';
import { OauthConsentModule } from './v1/oauth-consent/oauth-consent.module';
import { OauthAccessTokenModule } from './v1/oauth-access-token/oauth-access-token.module';
import { OauthRefreshTokenModule } from './v1/oauth-refresh-token/oauth-refresh-token.module';
import { OauthFlowModule } from './v1/oauth-flow/oauth-flow.module';

// integration polling

import { PollingModule } from './integration/_polling/polling.module';
import { UserIntegrationResyncModule } from './v1/user-integration-resync/user-integration-resync.module';
import { InternalWorkerModule } from './v1/internal-worker/internal-worker.module';
import { IntegrationWorkerModule } from './integration/_polling/integration-worker.module';

// MCP server

import { McpModule } from './mcp/mcp.module';

import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  POSTGRES_SSL,
  PURPOSE,
} from './common/config/secrets';
import { postgresSslOption } from './common/config/deployment';

// app controllers

import { RootController } from './app.controller';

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
      database: POSTGRES_DB || 'canknowpy',
      ssl: postgresSslOption(POSTGRES_SSL),
      autoLoadEntities: true,
      // Migrations are the only schema-management mechanism now, for
      // every environment - see the Dockerfile CMD and
      // plans/migration-system-rewrite.md.
      synchronize: false,
      logging: false,
      namingStrategy: new SnakeNamingStrategy(),
      // node-postgres pool. Default is 10; raised to 30 so the polling
      // concurrency (task-runner, env-driven via TASK_RUNNER_CONCURRENCY,
      // default 10) doesn't bottleneck on DB connections even if it's tuned up.
      // Prod Postgres max_connections is 100, so this leaves ample headroom.
      extra: { max: 30 },
    }),

    // Observability modules (all marked as @Global())
    ContextModule,
    LoggerModule,
    TracingModule,
    MetricsModule,
    SessionModule,
    OpenSearchModule,
    HealthModule,

    // Global: exports ApiKeyAuthService so the auth guards can resolve API keys
    // in every context where they are instantiated. Registered before
    // AuthorizationModule, which depends on it.
    ApiKeyAuthModule,

    // Global: exports GrantAuthService for GrantGuard, for the same reason
    GrantAuthModule,

    AuthorizationModule,

    IntegrationModule,
    UserModule,
    OrganizationModule,
    OrganizationUserModule,
    TeamModule,
    TeamUserModule,
    OrganizationGrantModule,
    TeamUserIntegrationModule,
    InvitationModule,
    UserSessionModule,
    UserIntegrationModule,
    UserIntegrationContentModule,
    EmbeddingConfigModule,
    UserIntegrationEmbeddingConfigModule,
    RagConfigModule,
    AgentConfigModule,
    IntegrationConfigModule,
    ApiKeyModule,
    UserIntegrationContentTaskModule,
    RerankConfigModule,
    CitationConfigModule,
    UserSettingModule,
    TutorialStatusModule,
    SearchModule,
    RagOutputModule,
    AgentOutputModule,
    OauthClientModule,
    OauthConsentModule,
    OauthAccessTokenModule,
    OauthRefreshTokenModule,
    OauthFlowModule,

    // Background work (Epic Ur41rC5J, Phase 4). Two independent switches:
    //
    // RUN_WORKERS=false - no background work at all (no scheduler, no
    //   result ingest, no task worker), so a local instance pointed at prod
    //   (search/fusion tuning) can't touch production jobs.
    //
    // PURPOSE (common/config/secrets.ts) - what this process runs:
    //   unset         API side + the integration worker, in one process
    //   'api'         API side only: scheduling, enqueueing, result ingest,
    //                 task ledger, and the internal worker API that
    //                 integration workers call
    //   'integration' never reaches AppModule - main.ts boots
    //                 IntegrationWorkerModule alone
    //
    // UserIntegrationResyncModule injects PollingProducer, so it rides along.
    ...(process.env.RUN_WORKERS === 'false'
      ? []
      : [
          PollingModule,
          UserIntegrationResyncModule,
          InternalWorkerModule,
          ExpiredRowCleanupModule,
          ...(PURPOSE === '' ? [IntegrationWorkerModule] : []),
        ]),

    McpModule,
  ],
  controllers: [RootController],
})
export class AppModule implements NestModule {
  constructor(private readonly integrations: IntegrationLoaderService) {}

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(OrganizationQueryMiddleware).forRoutes('{*path}');
  }

  onApplicationBootstrap() {
    this.integrations.registerAll();
  }
}
