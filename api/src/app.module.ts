import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

import { MongoMemoryServer } from 'mongodb-memory-server';

// modules

import {
  HealthCheckController,
  SecretCheckController,
  StatusCheckController,
  RootController,
} from './app.controller';

import { AuthorizationModule } from './auth/authorization.module';

import { AgentModule } from './v1/agent/agent.module';
import { ConversationModule } from './v1/conversation/conversation.module';
import { ConversationMessageModule } from './v1/conversation-message/conversation-message.module';
import { SessionModule } from './v1/session/session.module';
import { UserIntegrationGmailModule } from './v1/user-integration-gmail/user-integration-gmail.module';
import { UserIntegrationGoogleCalendarModule } from './v1/user-integration-google-calendar/user-integration-google-calendar.module';
import { UserIntegrationRsyncModule } from './v1/user-integration-rsync/user-integration-rsync.module';
import { UserIntegrationSFTPModule } from './v1/user-integration-sftp/user-integration-sftp.module';
import { UserModule } from './v1/user/user.module';
import { UserWorkspaceModule } from './v1/user-workspace/user-workspace.module';
import { WorkspaceModule } from './v1/workspace/workspace.module';

// services

// MongoDB connection

// in memory mongo server
let mongoMemoryServer: MongoMemoryServer;

// import { MONGODB_CONNECTION_URL } from './database/mongoose-connection';

export async function mongoClose(): Promise<any> {
  if (mongoMemoryServer) {
    await mongoMemoryServer.stop();
  }
}

@Module({
  imports: [
    MongooseModule.forRootAsync({
      useFactory: async () => {
        // MongoDB is running in memory

        // if (process.env.MONGO_MEMORY === 'TRUE') {
        mongoMemoryServer = await MongoMemoryServer.create();
        return {
          uri: mongoMemoryServer.getUri(),
        };
        // }

        // MongoDB is running on a server

        // return {
        //   uri: MONGODB_CONNECTION_URL,
        // };
      },
    }),

    AuthorizationModule,

    AgentModule,
    ConversationModule,
    ConversationMessageModule,
    SessionModule,
    UserIntegrationGmailModule,
    UserIntegrationGoogleCalendarModule,
    UserIntegrationRsyncModule,
    UserIntegrationSFTPModule,
    UserModule,
    UserWorkspaceModule,
    WorkspaceModule,
  ],
  controllers: [
    HealthCheckController,
    SecretCheckController,
    StatusCheckController,
    RootController,
  ],
})
export class AppModule {}
