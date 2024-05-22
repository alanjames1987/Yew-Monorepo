import { Module } from '@nestjs/common';

// controllers

import { UserIntegrationRsyncController } from './user-integration-rsync.controller';

// services

import { UserIntegrationRsyncService } from './user-integration-rsync.service';

@Module({
  controllers: [UserIntegrationRsyncController],
  providers: [UserIntegrationRsyncService],
})
export class UserIntegrationRsyncModule {}
