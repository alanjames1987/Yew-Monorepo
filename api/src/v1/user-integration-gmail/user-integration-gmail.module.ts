import { Module } from '@nestjs/common';

// controllers

import { UserIntegrationGmailController } from './user-integration-gmail.controller';

// services

import { UserIntegrationGmailService } from './user-integration-gmail.service';

@Module({
  controllers: [UserIntegrationGmailController],
  providers: [UserIntegrationGmailService],
})
export class UserIntegrationGmailModule {}
