import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

import { UserCreateCommand } from '../v1/user/commands/user-create';
import { UserUpdatePasswordCommand } from '../v1/user/commands/user-update-password';
import { UserEntity } from '../v1/user/entities/user.entity';
import { UserService } from '../v1/user/user.service';

import { UserIntegrationCreateCommand } from '../v1/user-integration/commands/user-integration-create';
import { UserIntegrationEntity } from '../v1/user-integration/entities/user-integration.entity';
import { UserIntegrationService } from '../v1/user-integration/user-integration.service';

// Observability modules required by services
import { ContextModule } from '../common/context/context.module';
import { LoggerModule } from '../common/logger/logger.module';
import { TracingModule } from '../common/tracing/tracing.module';

// Integration loader required by UserIntegrationService
import { IntegrationLoaderModule } from '../common/integration-loader/integration-loader.module';

import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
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
      logging: process.env.NODE_ENV === 'development',
      namingStrategy: new SnakeNamingStrategy(),
    }),

    // Import entities directly, bypassing feature modules and their dependencies
    TypeOrmModule.forFeature([UserEntity, UserIntegrationEntity]),

    // Import observability modules for service dependencies
    ContextModule,
    LoggerModule,
    TracingModule,

    // Import integration loader for UserIntegrationService
    IntegrationLoaderModule,
  ],
  providers: [
    // Services
    UserService,
    UserIntegrationService,
    // Commands
    UserCreateCommand,
    UserUpdatePasswordCommand,
    UserIntegrationCreateCommand,
  ],
})
export class CliModule {}
