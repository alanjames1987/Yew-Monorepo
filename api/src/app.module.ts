import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { HealthCheckController } from './app.controller';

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

// TODO: eventually implement this better
// https://docs.nestjs.com/techniques/mongodb

let MONGODB_CONNECTION_URL;

if (!process.env.MONGO_USERNAME && !process.env.MONGO_PASSWORD) {
  MONGODB_CONNECTION_URL = `mongodb://${process.env.MONGO_URL}:${process.env.MONGO_PORT}`;
} else {
  MONGODB_CONNECTION_URL = `mongodb://${process.env.MONGO_USERNAME}:${process.env.MONGO_PASSWORD}@${process.env.MONGO_URL}:${process.env.MONGO_PORT}/${process.env.MONGO_DATABASE}`;
}

console.log(MONGODB_CONNECTION_URL);

@Module({
  imports: [
    MongooseModule.forRoot(MONGODB_CONNECTION_URL),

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
  controllers: [HealthCheckController],
})
export class AppModule {}
