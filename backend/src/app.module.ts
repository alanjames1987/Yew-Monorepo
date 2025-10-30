import { Module } from '@nestjs/common';

import { ScheduleModule } from '@nestjs/schedule';

import { MongooseModule } from '@nestjs/mongoose';

import { MongoMemoryServer } from 'mongodb-memory-server';

// integrations

import { main as helloWorldIntegration } from './integration/hello-world/main';

async function main() {
  const test = await helloWorldIntegration();
  console.log(test);
}

main();

// modules

import {
  HealthCheckController,
  SecretCheckController,
  DatabaseCheckController,
  IntegrationCheckController,
  RootController,
} from './app.controller';

import { AuthorizationModule } from './auth/authorization.module';

// observability modules
import { ContextModule } from './common/context/context.module';
import { LoggerModule } from './common/logger/logger.module';
import { TracingModule } from './common/tracing/tracing.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { HealthModule } from './common/health/health.module';

import { IntegrationModule } from './v1/integration/integration.module';

import { TestingModule } from './v1/testing/testing.module';

// import { AgentModule } from './v1/agent/agent.module';
// import { ConversationMessageModule } from './v1/conversation-message/conversation-message.module';
// import { ConversationModule } from './v1/conversation/conversation.module';
// import { SessionModule } from './v1/session/session.module';
// import { UserIntegrationGmailContentModule } from './v1/user-integration-gmail-content/user-integration-gmail-content.module';
// import { UserIntegrationGmailModule } from './v1/user-integration-gmail/user-integration-gmail.module';
// import { UserIntegrationGoogleCalendarModule } from './v1/user-integration-google-calendar/user-integration-google-calendar.module';
// import { UserIntegrationRsyncModule } from './v1/user-integration-rsync/user-integration-rsync.module';
// import { UserIntegrationSFTPModule } from './v1/user-integration-sftp/user-integration-sftp.module';
// import { UserModule } from './v1/user/user.module';
// import { UserWorkspaceModule } from './v1/user-workspace/user-workspace.module';
// import { WorkspaceModule } from './v1/workspace/workspace.module';

// services

// MongoDB connection

// in memory mongo server
let mongoMemoryServer: MongoMemoryServer;

import { MONGODB_CONNECTION_URL } from './common/config/secrets';

export async function mongoClose(): Promise<any> {
  if (mongoMemoryServer) {
    await mongoMemoryServer.stop();
  }
}

@Module({
  imports: [
    ScheduleModule.forRoot(),

    MongooseModule.forRootAsync({
      useFactory: async () => {
        // MongoDB is running in memory

        // if there is no MONGODB_CONNECTION_URL provided
        // then we are testing a cloud deploy deployment
        // and we should use the in memory database to not cause errors

        // if MONGO_MEMORY is TRUE
        // then we are testing a locally
        // and don't need a full database
        if (!MONGODB_CONNECTION_URL || process.env.MONGO_MEMORY === 'TRUE') {
          mongoMemoryServer = await MongoMemoryServer.create();
          return {
            uri: mongoMemoryServer.getUri(),
          };
        }

        // MongoDB is running on a server

        return {
          uri: MONGODB_CONNECTION_URL,
        };
      },
    }),

    // Observability modules (all marked as @Global())
    ContextModule,
    LoggerModule,
    TracingModule,
    MetricsModule,
    HealthModule,

    AuthorizationModule,

    IntegrationModule,

    TestingModule,

    // AgentModule,
    // ConversationMessageModule,
    // ConversationModule,
    // SessionModule,
    // UserIntegrationGmailContentModule,
    // UserIntegrationGmailModule,
    // UserIntegrationGoogleCalendarModule,
    // UserIntegrationRsyncModule,
    // UserIntegrationSFTPModule,
    // UserModule,
    // UserWorkspaceModule,
    // WorkspaceModule,
  ],
  controllers: [
    HealthCheckController,
    SecretCheckController,
    DatabaseCheckController,
    IntegrationCheckController,
    RootController,
  ],
})
export class AppModule {}
