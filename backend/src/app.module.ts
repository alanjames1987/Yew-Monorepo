import { Module, OnModuleInit } from '@nestjs/common';

import { ScheduleModule } from '@nestjs/schedule';

import { TypeOrmModule } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

// integrations

// import { main as helloWorldIntegration } from './integration/hello-world/main';

// async function main() {
//   const test = await helloWorldIntegration();
//   console.log(test);
// }

// main();

import { loadIntegrations } from './common/integration-loader';

// modules

import {
  HealthCheckController,
  SecretCheckController,
  DatabaseCheckController,
  IntegrationCheckController,
  RootController,
} from './app.controller';

import { AuthorizationModule } from './common/auth/authorization.module';

// observability modules
import { ContextModule } from './common/context/context.module';
import { LoggerModule } from './common/logger/logger.module';
import { TracingModule } from './common/tracing/tracing.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { HealthModule } from './common/health/health.module';

import { IntegrationModule } from './v1/integration/integration.module';
import { UserModule } from './v1/user/user.module';
import { UserIntegrationModule } from './v1/user-integration/user-integration.module';

import { TestingModule } from './v1/testing/testing.module';

// services

import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
} from './common/config/secrets';

@Module({
  imports: [
    ScheduleModule.forRoot(),

    TypeOrmModule.forRoot({
      type: 'postgres',
      host: POSTGRES_URL || 'localhost',
      port: parseInt(POSTGRES_PORT) || 5432,
      username: POSTGRES_USERNAME || 'postgres',
      password: POSTGRES_PASSWORD || 'postgres',
      database: POSTGRES_DB || 'yew',
      autoLoadEntities: true,
      synchronize: process.env.NODE_ENV !== 'production', // Auto-sync in dev only
      logging: process.env.NODE_ENV === 'development',
      namingStrategy: new SnakeNamingStrategy(),
    }),

    // Observability modules (all marked as @Global())
    ContextModule,
    LoggerModule,
    TracingModule,
    MetricsModule,
    HealthModule,

    AuthorizationModule,

    IntegrationModule,
    UserModule,
    UserIntegrationModule,

    TestingModule,
  ],
  controllers: [
    HealthCheckController,
    SecretCheckController,
    DatabaseCheckController,
    IntegrationCheckController,
    RootController,
  ],
})
export class AppModule implements OnModuleInit {
  onModuleInit() {
    const integrations = loadIntegrations();
    integrations.forEach((i) => i.register?.(this));
  }
}
