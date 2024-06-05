import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// controllers

import { UserIntegrationGoogleCalendarController } from './user-integration-google-calendar.controller';

// schemas

import {
  UserIntegrationGoogleCalendarEntity,
  UserIntegrationGoogleCalendarSchema,
} from './entities/user-integration-google-calendar.entity';

// services

import { UserIntegrationGoogleCalendarService } from './user-integration-google-calendar.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserIntegrationGoogleCalendarEntity.name,
        schema: UserIntegrationGoogleCalendarSchema,
      },
    ]),
  ],
  controllers: [UserIntegrationGoogleCalendarController],
  providers: [UserIntegrationGoogleCalendarService],
})
export class UserIntegrationGoogleCalendarModule {}
