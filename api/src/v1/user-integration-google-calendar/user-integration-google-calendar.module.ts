import { Module } from '@nestjs/common';

// controllers

import { UserIntegrationGoogleCalendarController } from './user-integration-google-calendar.controller';

// services

import { UserIntegrationGoogleCalendarService } from './user-integration-google-calendar.service';

@Module({
  controllers: [UserIntegrationGoogleCalendarController],
  providers: [UserIntegrationGoogleCalendarService],
})
export class UserIntegrationGoogleCalendarModule {}
