import { Module } from '@nestjs/common';

// modules

import { HealthCheckController } from './app.controller';

import { SessionModule } from './v1/session/session.module';

import { UserModule } from './v1/user/user.module';

import { UserWorkspaceModule } from './v1/user-workspace/user-workspace.module';

import { WorkspaceModule } from './v1/workspace/workspace.module';

import { UserIntegrationGmailModule } from './v1/user-integration-gmail/user-integration-gmail.module';
import { UserIntegrationGoogleCalendarModule } from './v1/user-integration-google-calendar/user-integration-google-calendar.module';
import { UserIntegrationRsyncModule } from './v1/user-integration-rsync/user-integration-rsync.module';
import { UserIntegrationSFTPModule } from './v1/user-integration-sftp/user-integration-sftp.module';

@Module({
  imports: [
    SessionModule,

    UserModule,

    UserWorkspaceModule,

    WorkspaceModule,

    UserIntegrationGmailModule,
    UserIntegrationGoogleCalendarModule,
    UserIntegrationRsyncModule,
    UserIntegrationSFTPModule,
  ],
  controllers: [HealthCheckController],
})
export class AppModule {}
