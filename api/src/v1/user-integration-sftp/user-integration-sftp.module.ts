import { Module } from '@nestjs/common';

// controllers

import { UserIntegrationSFTPController } from './user-integration-sftp.controller';

// services

import { UserIntegrationSFTPService } from './user-integration-sftp.service';

@Module({
  controllers: [UserIntegrationSFTPController],
  providers: [UserIntegrationSFTPService],
})
export class UserIntegrationSFTPModule {}
